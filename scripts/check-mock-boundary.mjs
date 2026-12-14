#!/usr/bin/env node
/**
 * check-mock-boundary.mjs — ratchet: UI/service không deep-import `marketplace/mock/*`,
 * phải đi qua port `@backend/marketplace`.
 *
 * `mock-boundary-allowlist.json` ghi số vi phạm cũ theo file; chỉ được GIẢM.
 * Dùng: node scripts/check-mock-boundary.mjs [--json] [--root <dir>]   (RC 1 = có vi phạm mới)
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const STRING_OR_COMMENT =
  /('(?:\\.|[^'\\\n])*'|"(?:\\.|[^"\\\n])*"|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const MOCK_IMPORT =
  /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)(['"])([^'"\n]*marketplace\/mock(?:\/[^'"\n]*)?)\1/g;

export function findMockBoundaryViolations(files) {
  const out = [];
  for (const { path, text } of files) {
    // Bỏ comment nhưng giữ số dòng và giữ nguyên chuỗi.
    const code = text.replace(STRING_OR_COMMENT, (m, str) => str ?? m.replace(/[^\n]/g, ' '));
    for (const m of code.matchAll(MOCK_IMPORT)) {
      out.push({ path, line: code.slice(0, m.index).split('\n').length, specifier: m[2] });
    }
  }
  return out;
}

/** Vi phạm vượt quá số được phép của từng file. */
export function findNewViolations(violations, allowed) {
  const seen = {};
  return violations.filter((v) => (seen[v.path] = (seen[v.path] ?? 0) + 1) > (allowed[v.path] ?? 0));
}

function main() {
  const here = dirname(fileURLToPath(import.meta.url));
  const argv = process.argv.slice(2);
  const rootAt = argv.indexOf('--root');
  const root = rootAt === -1 ? resolve(here, '..') : resolve(argv[rootAt + 1]);

  const files = readdirSync(join(root, 'src'), { recursive: true })
    .map((f) => join(root, 'src', f))
    .filter((f) => /\.tsx?$/.test(f))
    .sort()
    .map((f) => ({ path: relative(root, f).split(sep).join('/'), text: readFileSync(f, 'utf8') }))
    // Bên trong thư mục mock thì được import lẫn nhau.
    .filter((f) => !f.path.startsWith('src/backend/marketplace/'));

  const { files: allowed } = JSON.parse(readFileSync(join(here, 'mock-boundary-allowlist.json'), 'utf8'));
  const violations = findMockBoundaryViolations(files);
  const newViolations = findNewViolations(violations, allowed);
  const allowlisted = violations.length - newViolations.length;

  if (argv.includes('--json')) {
    console.log(JSON.stringify({ count: newViolations.length, allowlisted, newViolations, violations }, null, 2));
  } else {
    for (const v of newViolations) console.log(`${v.path}:${v.line} ${v.specifier}`);
    console.log(`check-mock-boundary: ${allowlisted} vi phạm đã allowlist / ${newViolations.length} vi phạm mới`);
  }
  process.exit(newViolations.length ? 1 : 0);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
