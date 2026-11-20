import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { reportIntake, reports } from '../src/reporting-prompts.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const marketplace = resolve(process.argv[2] ?? join(root, 'dist/reporting-marketplace'));
const json = path => JSON.parse(readFileSync(path, 'utf8'));
const { supportSkills } = json(join(root, 'plugin/runtime-files.json'));
const [entry] = json(join(marketplace, '.agents/plugins/marketplace.json')).plugins;
const plugin = resolve(marketplace, entry.source.path);
const manifest = json(join(plugin, '.codex-plugin/plugin.json'));
const [mcp] = Object.values(json(join(plugin, manifest.mcpServers)).mcpServers);
const runtime = join(plugin, 'runtime');

const baseline = { name: 'Test baseline', version: '1.0.0', kind: 'baseline' };
const dependency = { name: 'Test dependency', version: '1.0.0', kind: 'practice', baselinePracticeName: baseline.name };
const practice = { ...dependency, name: 'Test practice', practiceDependencyNames: [dependency.name] };
const documents = [
  { ...baseline, bundleSlug: 'service', id: 'bundle:service/documents/baseline/service.json' },
  { ...dependency, bundleSlug: 'support', id: 'bundle:support/documents/dependency.json' },
  { ...practice, bundleSlug: 'service', id: 'bundle:service/documents/practice/service.json' },
].map(document => ({ ...document, documentPath: document.id.split('/').slice(1).join('/') }));

const studio = createServer((request, response) => {
  const path = new URL(request.url, 'http://localhost').pathname;
  const payload = path === '/api/documents'
    ? { documents }
    : documents.find(document => path === `/api/documents/${document.bundleSlug}/${document.documentPath}`);
  response.writeHead(payload ? 200 : 404, { 'content-type': 'application/json' });
  response.end(JSON.stringify(payload ?? { error: 'Unknown fixture path' }));
});

async function getStudioDocuments(port) {
  const expand = value => value.replace('${PLUGIN_ROOT}', plugin);
  const child = spawn(mcp.command, mcp.args.map(expand), {
    cwd: expand(mcp.cwd),
    env: {
      ...process.env,
      KELEO_STUDIO_URL: `http://127.0.0.1:${port}/api/`,
      KELEO_STUDIO_BACKEND: 'rest',
      KELEO_STUDIO_AUTH: 'none',
    },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  const exited = once(child, 'exit');
  const reader = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const timeout = setTimeout(() => child.kill(), 10000);
  let id = 0;
  function send(message) {
    child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...message })}\n`);
  }
  async function ask(method, params = {}) {
    send({ id: ++id, method, params });
    const { value } = await reader.next();
    assert.ok(value, `No MCP response to ${method}`);
    const message = JSON.parse(value);
    assert.equal(message.id, id);
    assert.equal(message.error, undefined);
    return message.result;
  }
  async function call(name, args = {}) {
    const result = await ask('tools/call', { name, arguments: args });
    assert.ok(!result.isError, result.content[0]?.text);
    return JSON.parse(result.content[0].text);
  }
  try {
    const init = await ask('initialize', {
      protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'reporting-smoke', version: '1.0.0' },
    });
    assert.ok(init.capabilities.prompts);
    send({ method: 'notifications/initialized' });
    assert.deepEqual((await ask('prompts/list')).prompts.map(prompt => prompt.name), Object.keys(reports));
    const listed = await call('list_documents');
    const results = [];
    for (const { bundleSlug, documentPath } of listed.documents) {
      const document = await call('get_document', { bundle: bundleSlug, path: documentPath });
      results.push(document);
    }
    assert.deepEqual(results, documents);
    return results;
  } finally {
    child.stdin.end();
    await exited;
    clearTimeout(timeout);
  }
}

const workspace = mkdtempSync(join(tmpdir(), 'keleo-reporting-check-'));
function save(path, data) {
  const absolute = join(workspace, path);
  mkdirSync(dirname(absolute), { recursive: true });
  writeFileSync(absolute, typeof data === 'string' ? data : JSON.stringify(data));
  return absolute;
}
function run(utility, ...args) {
  return execFileSync('python3', [join(plugin, 'utils/run-reporting.py'), workspace, utility, ...args], {
    encoding: 'utf8',
  }).trim();
}
try {
  assert.deepEqual(readdirSync(join(plugin, 'skills')).sort(), [...Object.keys(reports), ...supportSkills].sort());
  assert.ok(mcp.env_vars.includes('KELEO_STUDIO_URL'));
  for (const name of [...Object.keys(reports), ...supportSkills]) {
    const skill = readFileSync(join(plugin, 'skills', name, 'SKILL.md'), 'utf8');
    assert.ok(skill.includes(`name: ${name}\n`));
    assert.match(skill, /reporting-runtime\.md/);
    if (Object.hasOwn(reports, name)) assert.ok(skill.includes(reportIntake), name);
    assert.ok(existsSync(join(runtime, 'skills', name, 'contract.feature')));
  }
  for (const guide of [
    'reporting-foundation/REPORT-FOUNDATION.md', 'planning-foundation/PLANNING-FOUNDATION.md',
    'verification-foundation/verifiers/report.md', 'diagram-foundation/DIAGRAM-FOUNDATION.md',
    'feedback-foundation/FEEDBACK-FOUNDATION.md',
  ]) assert.ok(existsSync(join(runtime, 'skills', guide)), guide);

  studio.listen(0, '127.0.0.1');
  await once(studio, 'listening');
  const downloaded = await getStudioDocuments(studio.address().port);
  for (const runId of ['first', 'second']) {
    const cache = `.keleo-reporting/runs/${runId}/studio`;
    const searchDirs = new Set();
    for (const document of downloaded) {
      const raw = save(`${cache}/../raw-${document.bundleSlug}-${document.kind}.json`, document);
      const materialized = run('materialize-studio-document', raw, '--cache-dir', cache);
      assert.equal(materialized, `${cache}/${document.bundleSlug}/${document.documentPath}`);
      searchDirs.add(dirname(materialized));
    }
    const effective = `.keleo-reporting/runs/${runId}/context.json`;
    run('resolve-context', '--by-name', practice.name, '--transitive', '-o', effective, '--search-dirs', ...searchDirs);
    const context = json(join(workspace, effective));
    assert.deepEqual(context._provenance.sourceVersions, {
      [baseline.name]: baseline.version, [dependency.name]: dependency.version, [practice.name]: practice.version,
    });
  }

  save('local/manifest.json', { documents: [{ documentName: practice.name, path: 'documents/practice.json' }] });
  save('local/documents/practice.json', practice);
  execFileSync('zip', ['-q', 'local.keleo', 'manifest.json', 'documents/practice.json'], { cwd: join(workspace, 'local') });
  run('inspect-keleo', 'local/local.keleo', '--extract-doc', practice.name, '-o', 'local/practice.json');
  assert.deepEqual(json(join(workspace, 'local/practice.json')), practice);

  const reportDir = 'reports/plugin-check';
  const history = JSON.parse(run('prompt-history', reportDir, '--init', '--type', 'report', '--name', 'Smoke check', '--prompt', 'Test provenance'));
  assert.equal(history.hooksActive, false);
  run('prompt-history', reportDir, '--add-decision', '--decision-label', 'Context', '--decision-text', 'Use synthetic fixtures');
  run('prompt-history', reportDir, '--finalize');
  assert.match(readFileSync(join(workspace, reportDir, '00-prompt-history.md'), 'utf8'), /Use synthetic fixtures/);
  assert.ok(!existsSync(join(runtime, '.tmp')));
  run('write-workspace-readmes', reportDir, '--fix');
  assert.ok(existsSync(join(workspace, reportDir, 'README.md')));

  const diagram = save(`${reportDir}/assets/topology.json`, {
    layout: 'flow', title: 'Service topology',
    nodes: [{ id: 'client', label: 'Client' }, { id: 'service', label: 'Service' }],
    edges: [{ from: 'client', to: 'service' }],
  });
  const svg = join(dirname(diagram), 'topology.svg');
  run('render-diagram', diagram, '-o', svg);
  assert.match(readFileSync(svg, 'utf8'), /<svg/);
  run('lint-report', '--selftest');
  run('verification-gate', '--selftest');
  run('team-meeting', 'self-test');
  const series = save('reports/service/series.json', json(join(runtime, 'skills/team-meeting/references/example-series.json')));
  save('reports/service/context/merged-practice.json', practice);
  const prepared = JSON.parse(run('team-meeting', 'prepare', series, '--at', '2026-10-26T10:00:00+00:00', '--fix'));
  assert.ok(existsSync(prepared.configuration));
  assert.ok(existsSync(join(prepared.directory, 'context/1-merged-practice.json')));
  assert.throws(() => run('team-meeting', 'prepare', series, '--at', '2026-10-26T10:00:00+00:00', '--fix'), /Instance already exists/);
  run('team-meeting', 'sync-registry', '--fix');
  assert.ok(existsSync(join(workspace, 'config/team-meeting/recurring-meetings.json')));
  console.log('Keleo Reporting package check passed.');
} finally {
  if (studio.listening) studio.close();
  rmSync(workspace, { recursive: true, force: true });
}
