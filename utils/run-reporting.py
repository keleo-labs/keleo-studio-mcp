"""Run a bundled reporting utility with an explicit, writable workspace."""

import argparse
import os
from pathlib import Path
import re
import sys


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("workspace", type=Path)
    parser.add_argument("utility")
    parser.add_argument("arguments", nargs=argparse.REMAINDER)
    args = parser.parse_args()
    runtime = Path(__file__).resolve().parent.parent / "runtime"
    workspace = args.workspace.resolve()
    if not workspace.is_dir() or runtime.parent in (workspace, *workspace.parents):
        parser.error("Choose an existing workspace outside the plugin installation")
    if not re.fullmatch(r"[a-z][a-z0-9-]*", args.utility):
        parser.error("Expected a bundled utility name without the .py suffix")
    utility = runtime / "utils" / f"{args.utility}.py"
    if not utility.is_file():
        parser.error(f"Unknown reporting utility: {args.utility}")

    os.chdir(workspace)
    env = {**os.environ, "KELEO_REPORTING_WORKSPACE": str(workspace), "PYTHONDONTWRITEBYTECODE": "1"}
    os.execve(sys.executable, [sys.executable, str(utility), *args.arguments], env)


if __name__ == "__main__":
    main()
