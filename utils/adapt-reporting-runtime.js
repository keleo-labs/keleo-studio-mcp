import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export function adaptRuntime(runtime) {
  function replace(file, before, after) {
    const path = join(runtime, file);
    const source = readFileSync(path, 'utf8');
    if (source.indexOf(before) === -1 || source.indexOf(before) !== source.lastIndexOf(before)) {
      throw new Error(`Review the packaged adaptation for ${file}: ${before}`);
    }
    writeFileSync(path, source.replace(before, () => after));
  }

  const workspace = 'KELEO_REPORTING_WORKSPACE';
  replace('utils/content-repos.py', 'from pathlib import Path', 'import os\nfrom pathlib import Path');
  for (const script of ['content-repos', 'write-workspace-readmes']) {
    replace(`utils/${script}.py`, 'Path(__file__).resolve().parents[1]',
      `Path(os.environ.get("${workspace}", Path(__file__).resolve().parents[1]))`);
  }
  replace('utils/write-workspace-readmes.py', '            folders.extend(p for p in root.iterdir() if p.is_dir())',
    '            if root.is_dir():\n                folders.extend(p for p in root.iterdir() if p.is_dir())');

  replace('utils/_shared.py', '    current = Path(__file__).resolve().parent.parent\n',
    `    if os.environ.get("${workspace}"):\n        return Path(os.environ["${workspace}"])\n    current = Path(__file__).resolve().parent.parent\n`);

  const history = 'utils/prompt-history.py';
  replace(history, '    os.makedirs(os.path.dirname(POINTER_PATH), exist_ok=True)',
    `    if os.environ.get("${workspace}"):\n        return\n    os.makedirs(os.path.dirname(POINTER_PATH), exist_ok=True)`);
  replace(history, '    with contextlib.suppress(OSError):\n        os.remove(POINTER_PATH)',
    `    if os.environ.get("${workspace}"):\n        return\n    with contextlib.suppress(OSError):\n        os.remove(POINTER_PATH)`);
  replace(history, '    try:\n        with open(POINTER_PATH, "r", encoding="utf-8") as f:',
    `    if os.environ.get("${workspace}"):\n        return None\n    try:\n        with open(POINTER_PATH, "r", encoding="utf-8") as f:`);
  replace(history, '"hooksActive": True', `"hooksActive": not bool(os.environ.get("${workspace}"))`);

  const materialize = 'utils/materialize-studio-document.py';
  replace(materialize, '    parser.add_argument("source", help="Raw JSON returned by Studio MCP get_document")',
    '    parser.add_argument("source", help="Raw JSON returned by Studio MCP get_document")\n' +
    '    parser.add_argument("--cache-dir", type=Path, required=True, help="Isolated cache for this report run")');
  replace(materialize, 'print(materialize(args.source))', 'print(materialize(args.source, args.cache_dir))');
  replace(materialize, '    # shortcut: cache flattens document paths, extend names if a bundle repeats a basename.\n' +
    '    filename = Path(identifier[len(prefix):]).name\n' +
    '    if not SLUG.fullmatch(slug) or not filename.endswith(".json") or not SLUG.fullmatch(filename):',
    '    parts = identifier[len(prefix):].split("/")\n' +
    '    if not SLUG.fullmatch(slug) or not parts[-1].endswith(".json") or any(not SLUG.fullmatch(part) for part in parts):');
  replace(materialize, '    directory = Path(cache) / slug\n' +
    '    if directory.is_symlink():\n' +
    '        raise ValueError("Studio cache directory is a symlink")\n' +
    '    directory.mkdir(parents=True, exist_ok=True)\n' +
    '    output = directory / filename',
    '    directory = Path(cache)\n' +
    '    for part in [slug, *parts[:-1]]:\n' +
    '        directory /= part\n' +
    '        if directory.is_symlink():\n' +
    '            raise ValueError("Studio cache directory is a symlink")\n' +
    '    directory.mkdir(parents=True, exist_ok=True)\n' +
    '    output = directory / parts[-1]');

  const meeting = 'utils/team-meeting.py';
  replace(meeting, 'from copy import deepcopy', 'from copy import deepcopy\nimport os');
  replace(meeting, 'ROOT = Path(__file__).resolve().parents[1]',
    `ROOT = Path(__file__).resolve().parents[1]\nWORKSPACE = Path(os.environ.get("${workspace}", ROOT))`);
  replace(meeting, '    schema_dir = Path(project_root) / "skills/team-meeting/references"',
    '    schema_dir = Path(project_root) / "skills/team-meeting/references"\n' +
    '    if not schema_dir.is_dir():\n        schema_dir = ROOT / "skills/team-meeting/references"');
  replace(meeting, '    base, series = read_json(global_path), read_json(series_path)',
    '    if not global_path.is_file() and project_root == WORKSPACE:\n' +
    '        global_path = ROOT / "config/team-meeting/signals.json"\n' +
    '    base, series = read_json(global_path), read_json(series_path)');
  replace(meeting, 'sub.add_argument("--project-root", type=Path, default=ROOT)', 'sub.add_argument("--project-root", type=Path, default=WORKSPACE)');
  replace(meeting, 'registry.add_argument("--project-root", type=Path, default=ROOT)', 'registry.add_argument("--project-root", type=Path, default=WORKSPACE)');
}
