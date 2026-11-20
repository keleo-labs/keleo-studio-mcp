import { execFileSync } from 'node:child_process';
import {
  copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { reportIntake, reports } from '../src/reporting-prompts.js';
import { adaptRuntime } from './adapt-reporting-runtime.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const { values } = parseArgs({
  options: {
    pgen: { type: 'string', default: resolve(root, '../keleo-pgen-llm') },
    language: { type: 'string', default: resolve(root, '../keleo-language') },
    out: { type: 'string', default: join(root, 'dist/reporting-marketplace') },
  },
});
const sources = JSON.parse(readFileSync(join(root, 'plugin/runtime-files.json'), 'utf8'));
const skills = [...Object.keys(reports), ...sources.supportSkills];
const pluginName = 'keleo-reporting';
const pluginVersion = '1.1.0';
const displayName = 'Keleo Reporting';
const description = 'Use Keleo Studio bundles to write reports, architecture, plans, reviews and meeting briefings.';

function write(path, data) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, data);
}

function writeJson(path, data) {
  write(path, `${JSON.stringify(data, null, 2)}\n`);
}

function exportFiles(repo, revision, paths, destination, aliases = {}) {
  const lookup = execFileSync('git', ['-C', repo, 'ls-tree', '-r', '-z', revision, '--', ...paths], { encoding: 'utf8' });
  const entries = new Map(lookup.split('\0').filter(Boolean).map(entry => {
    const [metadata, path] = entry.split('\t');
    const [mode, , object] = metadata.split(' ');
    return [path, { mode, object }];
  }));
  for (const path of paths) {
    if (!entries.has(path) && ![...entries.keys()].some(entry => path.endsWith('/') && entry.startsWith(path))) {
      throw new Error(`Missing ${path} in ${repo} at ${revision}`);
    }
  }
  for (const [path, { mode, object }] of entries) {
    if (!['100644', '100755'].includes(mode)) throw new Error(`Expected a regular pinned file: ${path}`);
    const data = execFileSync('git', ['-C', repo, 'cat-file', 'blob', object], { maxBuffer: 16 * 1024 * 1024 });
    write(join(destination, aliases[path] ?? path), data);
  }
}

const destination = resolve(values.out);
if (existsSync(destination)) throw new Error(`Choose a new output path. Already exists: ${destination}`);
mkdirSync(dirname(destination), { recursive: true });
const staging = mkdtempSync(join(dirname(destination), '.reporting-build-'));

try {
  const plugin = join(staging, 'plugins', pluginName);
  const runtime = join(plugin, 'runtime');
  exportFiles(values.pgen, sources.keleoPgenLlm.revision, [
    ...sources.keleoPgenLlm.paths,
    ...skills.flatMap(skill => [`skills/${skill}/SKILL.md`, `skills/${skill}/contract.feature`]),
    'skills/team-meeting/references/',
  ], runtime);
  exportFiles(values.language, sources.keleoLanguage.revision, sources.keleoLanguage.paths, join(runtime, 'deps'));
  exportFiles(values.language, sources.keleoLanguage.revision, Object.keys(sources.keleoLanguage.validators),
    runtime, sources.keleoLanguage.validators);
  adaptRuntime(runtime);

  // Codex's compatibility manifest supports env_vars for local Studio credentials.
  writeJson(join(plugin, '.codex-plugin/plugin.json'), {
    name: pluginName, version: pluginVersion, description,
    skills: './skills/',
    mcpServers: './.mcp.json',
    requires_local_executor: true,
    interface: { displayName },
  });
  writeJson(join(plugin, '.mcp.json'), {
    mcpServers: {
      'keleo-studio': {
        type: 'stdio',
        command: 'node',
        args: ['${PLUGIN_ROOT}/server/src/server.js'],
        cwd: '${PLUGIN_ROOT}',
        env_vars: [
          'KELEO_STUDIO_URL', 'KELEO_STUDIO_BACKEND', 'KELEO_STUDIO_AUTH', 'KELEO_STUDIO_TOKEN',
          'KELEO_STUDIO_OIDC_ISSUER', 'KELEO_STUDIO_OAUTH_CLIENT_ID', 'KELEO_STUDIO_OAUTH_SCOPES',
        ],
      },
    },
  });
  writeJson(join(staging, '.agents/plugins/marketplace.json'), {
    name: pluginName,
    interface: { displayName },
    plugins: [{ name: pluginName, source: { source: 'local', path: `./plugins/${pluginName}` },
      policy: { installation: 'AVAILABLE', authentication: 'ON_INSTALL' }, category: 'Productivity' }],
  });

  const guidance = ['reporting-runtime.md', 'meeting-writing.md'];
  for (const name of guidance) {
    const path = join(plugin, 'references', name);
    mkdirSync(dirname(path), { recursive: true });
    copyFileSync(join(root, 'plugin', name), path);
  }
  for (const skill of skills) {
    const canonical = readFileSync(join(runtime, 'skills', skill, 'SKILL.md'), 'utf8');
    const frontmatter = canonical.match(/^---\r?\n([\s\S]+?)\r?\n---/);
    if (!frontmatter) throw new Error(`Missing skill frontmatter: ${skill}`);
    const intake = Object.hasOwn(reports, skill) ? `${reportIntake}\n\n` : '';
    write(join(plugin, 'skills', skill, 'SKILL.md'),
      `${frontmatter[0]}\n\n${intake}Read the [installed runtime instructions](../../references/reporting-runtime.md) first.\n` +
      `Then follow the [canonical workflow](../../runtime/skills/${skill}/SKILL.md) with the installed workflow's intake, paths, provenance and integrations.\n`);
  }
  writeJson(join(plugin, 'source-revisions.json'), {
    keleoPgenLlm: sources.keleoPgenLlm.revision,
    keleoLanguage: sources.keleoLanguage.revision,
    studioMcp: JSON.parse(readFileSync(join(root, 'package.json'), 'utf8')).version,
  });
  write(join(plugin, 'NOTICE.md'),
    'The reporting runtime includes modified files from [keleo-labs/keleo-pgen-llm](https://github.com/keleo-labs/keleo-pgen-llm) (Apache-2.0). See runtime/LICENSE.\n\n' +
    'The Practice Language schemas and validators are from [keleo-labs/keleo-language](https://github.com/keleo-labs/keleo-language) (CC BY 4.0). See runtime/deps/LICENSE and source-revisions.json.\n');

  const server = join(plugin, 'server');
  mkdirSync(join(server, 'src'), { recursive: true });
  for (const file of ['server', 'api', 'auth', 'rest-api', 'oauth', 'reporting-prompts']) {
    copyFileSync(join(root, 'src', `${file}.js`), join(server, 'src', `${file}.js`));
  }
  for (const file of ['package.json', 'package-lock.json']) {
    copyFileSync(join(root, file), join(server, file));
  }
  mkdirSync(join(plugin, 'utils'));
  copyFileSync(join(root, 'utils/run-reporting.py'), join(plugin, 'utils/run-reporting.py'));
  execFileSync('npm', ['ci', '--omit=dev', '--ignore-scripts', '--no-audit', '--no-fund'], {
    cwd: server,
    stdio: 'inherit',
  });
  renameSync(staging, destination);
  process.stdout.write(`${destination}\n`);
} finally {
  rmSync(staging, { recursive: true, force: true });
}
