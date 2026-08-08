#!/usr/bin/env python3
"""
Compare a coverage JSON report against a committed baseline and fail when
total coverage regresses beyond an allowed tolerance.

Supports two JSON shapes:
  - coverage.py's `--cov-report=json` output (backend): totals.percent_covered
  - vitest's `--coverage.reporter=json-summary` output (frontend): total.lines.pct

If the baseline file does not exist yet, the check is skipped (exit 0) rather
than silently adopting whatever the current run measured as truth — a
baseline should only be established from a trustworthy, complete run and
committed deliberately with --update-baseline.

Usage:
    check-coverage-delta.py <current.json> <baseline.json> [--tolerance PCT]
    check-coverage-delta.py <current.json> <baseline.json> --update-baseline
"""

import argparse
import json
import shutil
import sys
from pathlib import Path


def _extract_percent(data: dict) -> float:
    if "totals" in data and "percent_covered" in data["totals"]:
        return float(data["totals"]["percent_covered"])
    if "total" in data and "lines" in data["total"]:
        return float(data["total"]["lines"]["pct"])
    raise ValueError(
        "Unrecognized coverage JSON shape — expected coverage.py "
        "(totals.percent_covered) or vitest json-summary (total.lines.pct)"
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("current", type=Path, help="Path to the coverage JSON produced by this run")
    parser.add_argument("baseline", type=Path, help="Path to the committed baseline coverage JSON")
    parser.add_argument(
        "--tolerance",
        type=float,
        default=0.5,
        help="Allowed coverage drop in percentage points before failing (default: 0.5)",
    )
    parser.add_argument(
        "--update-baseline",
        action="store_true",
        help="Overwrite the baseline with the current report and exit 0",
    )
    args = parser.parse_args()

    if not args.current.exists():
        print(f"Coverage report not found: {args.current}", file=sys.stderr)
        return 1

    current_data = json.loads(args.current.read_text())
    current_pct = _extract_percent(current_data)

    if args.update_baseline:
        args.baseline.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(args.current, args.baseline)
        print(f"Baseline updated at {args.baseline}: {current_pct:.2f}%")
        return 0

    if not args.baseline.exists():
        print(
            f"No baseline found at {args.baseline} — skipping regression check. "
            "Establish one from a trustworthy run with --update-baseline."
        )
        return 0

    baseline_data = json.loads(args.baseline.read_text())
    baseline_pct = _extract_percent(baseline_data)

    delta = current_pct - baseline_pct
    print(f"Coverage: baseline={baseline_pct:.2f}% current={current_pct:.2f}% delta={delta:+.2f}pp")

    if delta < -args.tolerance:
        print(
            f"Coverage regressed by {abs(delta):.2f} percentage points "
            f"(tolerance: {args.tolerance:.2f}pp). Failing build.",
            file=sys.stderr,
        )
        return 1

    return 0


if __name__ == "__main__":
    sys.exit(main())
