#!/usr/bin/env python3
"""Consistency checks for Mell's documentation.

Catches drift that markdownlint and link checks cannot see:
- every ADR file is listed in docs/adr/README.md and in PLAN.md section 21, and vice versa
- ADR numbers are sequential and unique
- the README badge shows the right ADR count and the plan version
- ids in the plan and threat model (R-, OD-, S, AB, SEC-) are unique

Usage: python3 scripts/check-docs.py   (exit code 1 on any problem)
"""

from __future__ import annotations

import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ADR_DIR = ROOT / "docs" / "adr"
PLAN = ROOT / "docs" / "PLAN.md"
ADR_INDEX = ADR_DIR / "README.md"
README = ROOT / "README.md"
THREAT_MODEL = ROOT / "docs" / "security" / "threat-model.md"


def adr_files() -> list[str]:
    return sorted(p.name[:4] for p in ADR_DIR.glob("[0-9][0-9][0-9][0-9]-*.md"))


def check_adrs(problems: list[str]) -> int:
    files = adr_files()
    expected = [f"{n:04d}" for n in range(1, len(files) + 1)]
    if files != expected:
        problems.append(f"ADR numbers are not sequential: {files}")

    index = re.findall(r"^\| (\d{4}) \|", ADR_INDEX.read_text(encoding="utf-8"), re.M)
    if sorted(index) != files:
        problems.append(f"docs/adr/README.md index {sorted(index)} does not match files {files}")

    plan_rows = re.findall(r"^\| \[(\d{4})\]\(adr/", PLAN.read_text(encoding="utf-8"), re.M)
    if sorted(plan_rows) != files:
        problems.append(f"PLAN.md ADR table {sorted(plan_rows)} does not match files {files}")
    return len(files)


def check_readme(adr_count: int, problems: list[str]) -> None:
    readme = README.read_text(encoding="utf-8")
    badge = re.search(r"decisions-(\d+)_ADRs", readme)
    if not badge or int(badge.group(1)) != adr_count:
        problems.append(f"README ADR badge shows {badge.group(1) if badge else 'nothing'}, expected {adr_count}")

    version = re.search(r"Status\s*\|\s*Draft v([\d.]+)", PLAN.read_text(encoding="utf-8"))
    plan_badge = re.search(r"plan-v([\d.]+)-", readme)
    if not version or not plan_badge or version.group(1) != plan_badge.group(1):
        problems.append(
            f"README plan badge {plan_badge.group(1) if plan_badge else '?'} "
            f"does not match PLAN.md version {version.group(1) if version else '?'}"
        )


def check_unique_ids(problems: list[str]) -> None:
    sources = {
        PLAN: [r"^\| (R-\d+) ", r"^\| (OD-\d+) "],
        THREAT_MODEL: [r"^\| (S\d+) \|", r"^\| (AB\d+) \|", r"^\| (SEC-\d+) \|", r"^\| (T\d+) \|", r"^\| (A\d+) \|"],
    }
    for path, patterns in sources.items():
        text = path.read_text(encoding="utf-8")
        for pattern in patterns:
            ids = re.findall(pattern, text, re.M)
            duplicates = sorted({i for i in ids if ids.count(i) > 1})
            if duplicates:
                problems.append(f"{path.relative_to(ROOT)}: duplicate ids {duplicates}")


def main() -> int:
    problems: list[str] = []
    adr_count = check_adrs(problems)
    check_readme(adr_count, problems)
    check_unique_ids(problems)
    for problem in problems:
        print(f"error: {problem}")
    if not problems:
        print(f"docs consistent: {adr_count} ADRs")
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
