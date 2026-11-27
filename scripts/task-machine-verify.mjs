#!/usr/bin/env node
/**
 * task-machine-verify.mjs — chạy gate offline cho một task mock-first và ghi evidence.
 *
 * Không chạy gate live (verify-rls/inspect-db) vì DB có thể paused/không có quyền.
 * Browser do verifier agent/MCP chạy riêng; script ghi browser=not-run trừ --browser-pass.
 *
 * Dùng:
 *   node scripts/task-machine-verify.mjs --task M0-01
 *   node scripts/task-machine-verify.mjs --task M0-01 --browser-pass
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const MANIFEST = join(ROOT, 'docs/superpowers/plans/2026-11-16-mock-first-marketplace.tasks.json');
const GATES = join(ROOT, 'scripts/gate-manifest.json');
const OUT_DIR = join(ROOT, '.loop/task-machine-evidence');

const argv = process.argv.slice(2);
const arg = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name) => argv.includes(name);

const readJson = (path, fallback) => {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
};
const sha256 = (path) => existsSync(path)
  ? createHash('sha256').update(readFileSync(path)).digest('hex')
  : null;
const head = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
const diffHash = () => createHash('sha256').update(execFileSync('git', ['diff'], { cwd: ROOT, encoding: 'utf8' })).digest('hex');

const taskId = arg('--task');
if (!taskId) {
  console.error('Thiếu --task <id>.');
  process.exit(2);
}
const manifest = readJson(MANIFEST, null);
const task = manifest?.tasks?.find((t) => t.id === taskId);
if (!task) {
  console.error(`Task ${taskId} không có trong manifest.`);
  process.exit(2);
}
const gateManifest = readJson(GATES, { gates: [] });
if (!Array.isArray(gateManifest.gates)) {
  console.error('gate-manifest.json không hợp lệ.');
  process.exit(2);
}

const commands = [];
function run(id, cmd) {
  const started = Date.now();
  let rc = 0;
  let tail = '';
  try {
    const out = execFileSync('bash', ['-lc', cmd], {
      cwd: ROOT,
      encoding: 'utf8',
      timeout: 300000,
      maxBuffer: 20 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    tail = String(out).slice(-1200);
  } catch (err) {
    rc = typeof err.status === 'number' ? err.status : 1;
    tail = String(err.stdout || '').slice(-800) + String(err.stderr || '').slice(-400);
  }
  commands.push({ id, cmd, rc, durationMs: Date.now() - started, tail: tail.trim().slice(-1200) });
  console.log(`${rc === 0 ? 'OK  ' : 'FAIL'} ${id} (${Date.now() - started}ms)`);
  return rc;
}

// Gate offline theo manifest; bỏ live.
for (const gate of gateManifest.gates) {
  if (gate.live) {
    commands.push({ id: gate.id, cmd: gate.cmd, rc: null, skipped: 'live', durationMs: 0, tail: 'skipped: live DB gate' });
    continue;
  }
  run(gate.id, gate.cmd);
}

// Mock-specific static checks: không cho import Supabase trong marketplace mock.
try {
  // Chỉ bắt import/from thật; comment được phép nhắc tên module.
  const cmd = "grep -R -n -E \"from ['\\\"](@backend/supabase|@supabase/)|import\\(['\\\"](@backend/supabase|@supabase/)\" src/backend/marketplace 2>/dev/null || true";
  const grep = execFileSync('bash', ['-lc', cmd], { cwd: ROOT, encoding: 'utf8' });
  commands.push({ id: 'mock-no-supabase-import', cmd, rc: grep.trim() ? 1 : 0, durationMs: 0, tail: grep.trim().slice(0, 400) });
} catch {
  commands.push({ id: 'mock-no-supabase-import', cmd: 'grep import @backend/supabase|@supabase', rc: 1, durationMs: 0, tail: 'grep failed' });
}

const failed = commands.filter((c) => c.rc !== null && c.rc !== 0);
const verdict = failed.length ? 'fail' : 'pass';
const evidence = {
  task: task.id,
  generatedAt: new Date().toISOString(),
  head: head(),
  diffHash: diffHash(),
  verdict,
  browser: has('--browser-pass') ? 'pass' : 'not-run',
  files: (task.files || []).map((f) => ({ path: f, sha256: sha256(join(ROOT, f)) })),
  commands,
  failed: failed.map((c) => c.id),
  note: 'Offline gates only; live DB gates skipped. Browser must be supplied by verifier/MCP.',
};
const out = join(OUT_DIR, `${task.id}.json`);
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(evidence, null, 2) + '\n');
console.log(`\n${verdict.toUpperCase()} — evidence: ${out}`);
process.exit(verdict === 'pass' ? 0 : 1);
