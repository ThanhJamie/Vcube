#!/usr/bin/env node
/**
 * task-machine-next.mjs — bộ não chọn/dispatch task cho plan mock-first.
 *
 * Chỉ đọc manifest + ghi state/backup trong .loop/. Không sửa source trừ --rollback
 * (khôi phục đúng file thuộc task từ backup).
 *
 * Dùng:
 *   node scripts/task-machine-next.mjs --pretty
 *   node scripts/task-machine-next.mjs --next --limit 3 --phase M0
 *   node scripts/task-machine-next.mjs --start M0-01
 *   node scripts/task-machine-next.mjs --complete M0-01 --evidence .loop/task-machine-evidence/M0-01.json
 *   node scripts/task-machine-next.mjs --block M0-01 --reason "..."
 *   node scripts/task-machine-next.mjs --rollback M0-01
 *   node scripts/task-machine-next.mjs --status
 *   node scripts/task-machine-next.mjs --validate
 *   node scripts/task-machine-next.mjs --reset
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync, cpSync, rmSync, readdirSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const ROOT = process.cwd();
const MANIFEST = join(ROOT, 'docs/superpowers/plans/2026-11-16-mock-first-marketplace.tasks.json');
const LOOP = join(ROOT, '.loop');
const STATE = join(LOOP, 'task-machine-state.json');
const BACKUPS = join(LOOP, 'task-machine-backups');
const EVIDENCE = join(LOOP, 'task-machine-evidence');

const argv = process.argv.slice(2);
const arg = (name) => {
  const i = argv.indexOf(name);
  return i >= 0 ? argv[i + 1] : undefined;
};
const has = (name) => argv.includes(name);

const readJson = (path, fallback) => {
  try { return JSON.parse(readFileSync(path, 'utf8')); } catch { return fallback; }
};
const writeJson = (path, value) => {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(value, null, 2) + '\n');
};
const sha256 = (path) => existsSync(path) ? createHash('sha256').update(readFileSync(path)).digest('hex') : null;
const now = () => new Date().toISOString();
const head = () => execFileSync('git', ['rev-parse', 'HEAD'], { cwd: ROOT, encoding: 'utf8' }).trim();
const diffHash = () => {
  try { return createHash('sha256').update(execFileSync('git', ['diff'], { cwd: ROOT, encoding: 'utf8' })).digest('hex'); }
  catch { return null; }
};

if (!existsSync(MANIFEST)) {
  console.error(`Thiếu manifest: ${MANIFEST}`);
  process.exit(2);
}
const manifest = readJson(MANIFEST, null);
if (!manifest || !Array.isArray(manifest.tasks)) {
  console.error('Manifest không hợp lệ.');
  process.exit(2);
}
const tasks = manifest.tasks;
const byId = new Map(tasks.map((t) => [t.id, t]));

const defaultState = { iteration: 0, running: [], completed: {}, blocked: {}, history: [] };
const state = readJson(STATE, defaultState);
state.running ||= [];
state.completed ||= {};
state.blocked ||= {};
state.history ||= [];

const forbidden = manifest.forbiddenPaths || [];
const isForbidden = (file) => forbidden.some((p) => (p.endsWith('/') ? file.startsWith(p) : file === p));

function assertManifest() {
  const errors = [];
  const seen = new Set();
  for (const t of tasks) {
    if (!t.id || seen.has(t.id)) errors.push(`id trùng/thiếu: ${t.id}`);
    seen.add(t.id);
    for (const dep of t.depends || []) if (!byId.has(dep)) errors.push(`${t.id}: dependency không tồn tại ${dep}`);
    for (const file of t.files || []) if (isForbidden(file)) errors.push(`${t.id}: file bị cấm ${file}`);
    if (t.readOnly && (t.files || []).length > 0) errors.push(`${t.id}: readOnly nhưng có files`);
  }
  return errors;
}

function assertStartable(task) {
  const errors = [];
  if (!task) errors.push('Task không tồn tại.');
  if (state.completed[task.id]) errors.push(`${task.id}: đã complete.`);
  if (state.running.some((r) => r.id === task.id)) errors.push(`${task.id}: đang chạy.`);
  if (state.blocked[task.id]) errors.push(`${task.id}: đang blocked — gỡ bằng --unblock ${task.id} hoặc --reset.`);
  const missing = (task.depends || []).filter((d) => !state.completed[d]);
  if (missing.length) errors.push(`${task.id}: chưa xong dependency: ${missing.join(', ')}`);
  const runningFiles = new Set(state.running.flatMap((r) => r.files || []));
  const overlap = (task.files || []).filter((f) => runningFiles.has(f));
  if (overlap.length) errors.push(`${task.id}: file đang bị task khác giữ: ${overlap.join(', ')}`);
  return errors;
}

function snapshot(task) {
  const stamp = now().replace(/[:.]/g, '-');
  const dir = join(BACKUPS, task.id, stamp);
  mkdirSync(dir, { recursive: true });
  const files = [];
  for (const rel of task.files || []) {
    const src = join(ROOT, rel);
    const dst = join(dir, rel);
    if (existsSync(src)) {
      mkdirSync(dirname(dst), { recursive: true });
      cpSync(src, dst);
      files.push({ path: rel, existed: true, sha256: sha256(src) });
    } else {
      mkdirSync(dirname(dst), { recursive: true });
      writeFileSync(dst + '.missing', 'was missing before task\n');
      files.push({ path: rel, existed: false, sha256: null });
    }
  }
  writeJson(join(dir, '.meta.json'), {
    task: task.id,
    startedAt: now(),
    head: head(),
    diffHash: diffHash(),
    files,
  });
  return { dir, files };
}

function latestBackup(taskId) {
  const dir = join(BACKUPS, taskId);
  if (!existsSync(dir)) return null;
  const stamps = readdirSync(dir).sort();
  return stamps.length ? join(dir, stamps[stamps.length - 1]) : null;
}

function readyTasks({ limit = 3, phase } = {}) {
  const runningFiles = new Set(state.running.flatMap((r) => r.files || []));
  const out = [];
  const skipped = [];
  for (const t of tasks) {
    if (state.completed[t.id] || state.running.some((r) => r.id === t.id) || state.blocked[t.id]) continue;
    if (phase && t.phase !== phase) continue;
    const missing = (t.depends || []).filter((d) => !state.completed[d]);
    if (missing.length) { skipped.push({ id: t.id, reason: `depends: ${missing.join(',')}` }); continue; }
    const overlap = (t.files || []).filter((f) => runningFiles.has(f));
    if (overlap.length) { skipped.push({ id: t.id, reason: `file busy: ${overlap.join(',')}` }); continue; }
    out.push(t);
    for (const f of t.files || []) runningFiles.add(f);
    if (out.length >= limit) break;
  }
  return { ready: out, skipped };
}

if (has('--validate')) {
  const errors = assertManifest();
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  console.log(`task-machine: manifest OK — ${tasks.length} task; plan: ${manifest.plan}`);
  process.exit(0);
}

if (has('--reset')) {
  writeJson(STATE, defaultState);
  console.log('task-machine: state reset (source không đổi).');
  process.exit(0);
}

if (has('--status')) {
  const done = Object.keys(state.completed).length;
  console.log(`tasks ${done}/${tasks.length} complete; running ${state.running.length}; blocked ${Object.keys(state.blocked).length}`);
  for (const t of tasks) {
    const mark = state.completed[t.id] ? 'DONE' : state.running.some((r) => r.id === t.id) ? 'RUN ' : state.blocked[t.id] ? 'BLOCK' : 'open';
    console.log(`${mark.padEnd(5)} ${t.id.padEnd(6)} ${t.phase.padEnd(3)} ${t.title}`);
  }
  process.exit(0);
}

const startId = arg('--start');
if (startId) {
  const task = byId.get(startId);
  const errors = assertStartable(task);
  if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
  const snap = snapshot(task);
  state.running.push({ id: task.id, startedAt: now(), files: task.files || [], backup: snap.dir });
  state.iteration = (state.iteration || 0) + 1;
  state.history.push({ at: now(), event: 'start', task: task.id, head: head(), diffHash: diffHash(), backup: snap.dir });
  writeJson(STATE, state);
  console.log(`task-machine: started ${task.id}; backup ${snap.dir}`);
  process.exit(0);
}

const completeId = arg('--complete');
if (completeId) {
  const task = byId.get(completeId);
  if (!task) { console.error('Task không tồn tại.'); process.exit(1); }
  const evidencePath = arg('--evidence');
  if (!evidencePath) { console.error('--complete cần --evidence <json>.'); process.exit(1); }
  const evidence = readJson(resolve(ROOT, evidencePath), null);
  if (!evidence) { console.error(`Không đọc được evidence: ${evidencePath}`); process.exit(1); }
  if (evidence.task !== task.id) { console.error(`Evidence task=${evidence.task}, cần ${task.id}.`); process.exit(1); }
  if (evidence.verdict !== 'pass') { console.error(`Evidence verdict=${evidence.verdict}, cần pass.`); process.exit(1); }
  const failedCommands = Array.isArray(evidence.commands)
    ? evidence.commands.filter((c) => c.rc !== null && c.rc !== undefined && c.rc !== 0)
    : null;
  if (!Array.isArray(evidence.commands) || failedCommands.length > 0) {
    console.error('Evidence có command rc != 0.'); process.exit(1);
  }
  const skippedLive = evidence.commands.filter((c) => c.rc === null && c.skipped === 'live');
  if (skippedLive.length) console.log(`task-machine: ${skippedLive.length} live gate skipped (offline evidence).`);
  const needsBrowser = (task.files || []).some((f) => f.endsWith('.tsx')) || task.id === 'M5-02';
  if (needsBrowser && evidence.browser !== 'pass') {
    console.error(`${task.id}: task UI cần evidence.browser='pass' (chạy verifier browser 390/768/1440).`);
    process.exit(1);
  }
  state.running = state.running.filter((r) => r.id !== task.id);
  state.completed[task.id] = { at: now(), evidence: evidencePath, head: evidence.head || head() };
  delete state.blocked[task.id];
  state.history.push({ at: now(), event: 'complete', task: task.id, evidence: evidencePath, head: evidence.head || head() });
  writeJson(STATE, state);
  console.log(`task-machine: complete ${task.id}.`);
  process.exit(0);
}

const unblockId = arg('--unblock');
if (unblockId) {
  const task = byId.get(unblockId);
  if (!task) { console.error('Task không tồn tại.'); process.exit(1); }
  delete state.blocked[task.id];
  state.history.push({ at: now(), event: 'unblock', task: task.id });
  writeJson(STATE, state);
  console.log(`task-machine: unblocked ${task.id}.`);
  process.exit(0);
}

const blockId = arg('--block');
if (blockId) {
  const task = byId.get(blockId);
  if (!task) { console.error('Task không tồn tại.'); process.exit(1); }
  const reason = arg('--reason') || 'không có lý do';
  state.running = state.running.filter((r) => r.id !== task.id);
  state.blocked[task.id] = { at: now(), reason };
  state.history.push({ at: now(), event: 'block', task: task.id, reason });
  writeJson(STATE, state);
  console.log(`task-machine: blocked ${task.id}: ${reason}`);
  process.exit(0);
}

const rollbackId = arg('--rollback');
if (rollbackId) {
  const task = byId.get(rollbackId);
  if (!task) { console.error('Task không tồn tại.'); process.exit(1); }
  const dir = latestBackup(task.id);
  if (!dir) { console.error(`Không có backup cho ${task.id}.`); process.exit(1); }
  const meta = readJson(join(dir, '.meta.json'), null);
  if (!meta) { console.error('Backup thiếu .meta.json.'); process.exit(1); }
  for (const row of meta.files || []) {
    const target = join(ROOT, row.path);
    const backupFile = join(dir, row.path);
    if (row.existed) {
      if (!existsSync(backupFile)) { console.error(`Thiếu backup file: ${backupFile}`); process.exit(1); }
      mkdirSync(dirname(target), { recursive: true });
      cpSync(backupFile, target);
    } else {
      rmSync(target, { force: true });
    }
  }
  state.running = state.running.filter((r) => r.id !== task.id);
  state.blocked[task.id] = { at: now(), reason: `rollback from ${dir}` };
  state.history.push({ at: now(), event: 'rollback', task: task.id, backup: dir });
  writeJson(STATE, state);
  console.log(`task-machine: rollback ${task.id} from ${dir}`);
  process.exit(0);
}

const limit = Math.max(1, Number(arg('--limit') || 3));
const phase = arg('--phase');
const result = readyTasks({ limit, phase });
if (has('--pretty')) {
  console.log(`task-machine — HEAD ${head()} — dirtyHash ${String(diffHash()).slice(0, 12)}`);
  if (!result.ready.length) console.log('Không có task ready (kiểm tra dependency/blocked/file busy).');
  for (const t of result.ready) {
    console.log(`\n${t.id} [${t.phase}] ${t.title}`);
    console.log(`  agent: ${t.agent}`);
    console.log(`  files: ${(t.files || []).join(', ') || '(read-only)'}`);
    console.log(`  depends: ${(t.depends || []).join(', ') || '—'}`);
    console.log(`  acceptance: ${t.acceptance}`);
  }
  if (result.skipped.length) {
    console.log('\nSkipped:');
    for (const s of result.skipped.slice(0, 12)) console.log(`  ${s.id}: ${s.reason}`);
  }
} else {
  console.log(JSON.stringify({
    head: head(),
    diffHash: diffHash(),
    ready: result.ready,
    skipped: result.skipped,
    running: state.running,
    blocked: state.blocked,
  }, null, 2));
}
