/**
 * Unit test — A-8: THAM SỐ THỨ HAI (`verification`) của `printFileReadiness` chỉ được lấy từ MÁY CHỦ
 * (RPC `fn_order_print_files`, qua `printFiles.ts`): `<đơn>.printVerification` hoặc gọi thẳng
 * `getOrderPrintFiles`. Mọi dạng khác bị chặn.
 *
 * VÌ SAO
 * ------
 * `evaluatePrintFileGate(items, verification)` chỉ được mở cổng in khi `verification` là kết quả
 * XÁC MINH PHÍA MÁY CHỦ (object Storage tồn tại + quyền tải). Nếu một caller tương lai truyền
 * `verifiedPaths`/`verifiedCatalogProductIds` dựng từ JSON đơn hàng (dữ liệu client khai được)
 * thì cổng in bị mở bằng dữ liệu giả — đúng lỗ hổng CUS-05 (`docs/po/V1-QA-MATRIX.md`).
 * Test này là cổng tĩnh: quét `src/**` và FAIL nếu có call-site dùng đối số thứ hai, TRỪ hai
 * nơi hợp lệ:
 *   - `src/lib/printFileReadiness.ts`  — nơi ĐỊNH NGHĨA + gọi nội bộ;
 *   - `src/frontend/lib/productionRules.ts` — wrapper `canStartPrinting` chuyển tiếp verification
 *     do tầng gọi (server) cung cấp.
 *
 * GIỚI HẠN ĐÃ BIẾT (không che)
 * ----------------------------
 * Đây là kiểm tra VĂN BẢN, không phải type-check/CFG. Nó bắt được:
 *   - `evaluatePrintFileGate(items, verification)`, kể cả xuống dòng / trailing comma;
 *   - đối số lồng ngoặc `evaluatePrintFileGate([...], { ... })`.
 * Nó KHÔNG bắt được (báo rõ để không ai tưởng đã kín):
 *   - gọi qua alias/biến (`const g = evaluatePrintFileGate; g(items, v)`) hoặc `.apply/.call`;
 *   - verification đi qua biến trung gian rồi mới tới call-site (vẫn 1 đối số văn bản);
 *   - mã nằm trong `${…}` của template literal bị che cùng chuỗi (false negative);
 *   - cú pháp không phải lời gọi trực tiếp (`Reflect.apply`, `import()` động…).
 * Vì vậy nó là "chặn nợ mới", KHÔNG thay được review cho luồng dữ liệu lạ.
 *
 * Cách kiểm: che comment/chuỗi/regex (giữ nguyên độ dài + newline) rồi khớp ngoặc CÂN BẰNG trên
 * bản đã che — cùng kỹ thuật với `scripts/check-error-handling.mjs`.
 */

import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const ROOT = process.cwd();
const SRC_DIR = join(ROOT, 'src');

/** Ba hàm mở cổng in — đối số thứ hai là `PrintFileVerification` (chỉ server được tạo). */
const GUARDED_FUNCTIONS = ['evaluatePrintFileGate', 'canStartPrinting', 'printFileGateFields'] as const;

/** Hai file được phép chuyển tiếp `verification` (định nghĩa + wrapper). */
const ALLOWED_FILES = new Set([
  'src/lib/printFileReadiness.ts',
  'src/frontend/lib/productionRules.ts',
]);

/** Đối số thứ hai hợp lệ: kết quả máy chủ đã gắn vào đơn, hoặc gọi thẳng RPC. */
const SERVER_SOURCES = [
  /^(order|row)\.printVerification$/,
  /^\(await getOrderPrintFiles\(\[[\w.]+\]\)\)\.get\([\w.]+\)\?\.verification$/,
];

const IDENT_CHAR = /[A-Za-z0-9_$]/;

/** Ký tự đứng trước `/` mà sau nó `/…/` là REGEX chứ không phải phép chia. */
const PUNCT_BEFORE_REGEX = new Set([
  '(', ',', '=', ':', '[', '!', '&', '|', '?', '{', '}', ';', '+', '-', '*', '%', '<', '>', '~', '^',
]);
const KEYWORDS_BEFORE_REGEX = new Set([
  'return', 'typeof', 'instanceof', 'in', 'of', 'new', 'delete', 'void', 'throw',
  'case', 'do', 'else', 'yield', 'await',
]);

function regexAllowed(source: string, slashIndex: number): boolean {
  let i = slashIndex - 1;
  while (i >= 0 && /\s/.test(source[i])) i--;
  if (i < 0) return true;
  const prev = source[i];
  if (PUNCT_BEFORE_REGEX.has(prev)) return true;
  if (!IDENT_CHAR.test(prev)) return false;
  let start = i;
  while (start >= 0 && IDENT_CHAR.test(source[start])) start--;
  return KEYWORDS_BEFORE_REGEX.has(source.slice(start + 1, i + 1));
}

/**
 * Che comment / chuỗi / regex thành khoảng trắng, GIỮ newline để số dòng không lệch.
 * Template literal bị che toàn bộ (kể cả `${…}`) — đã ghi ở giới hạn đầu file.
 */
export function maskNonCode(source: string): string {
  const out: string[] = [];
  const n = source.length;
  let i = 0;
  while (i < n) {
    const ch = source[i];
    const next = source[i + 1];

    if (ch === '/' && next === '/') {
      while (i < n && source[i] !== '\n') {
        out.push(' ');
        i++;
      }
      continue;
    }

    if (ch === '/' && next === '*') {
      out.push(' ', ' ');
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) {
        out.push(source[i] === '\n' ? '\n' : ' ');
        i++;
      }
      if (i < n) {
        out.push(' ', ' ');
        i += 2;
      }
      continue;
    }

    if (ch === '"' || ch === "'" || ch === '`') {
      const quote = ch;
      out.push(' ');
      i++;
      while (i < n) {
        if (source[i] === '\\') {
          out.push(' ', ' ');
          i += 2;
          continue;
        }
        if (source[i] === quote) {
          out.push(' ');
          i++;
          break;
        }
        out.push(source[i] === '\n' ? '\n' : ' ');
        i++;
      }
      continue;
    }

    if (ch === '/' && regexAllowed(source, i)) {
      out.push(' ');
      i++;
      let inClass = false;
      while (i < n) {
        const c = source[i];
        if (c === '\n') break; // không phải regex thật — trả lại như code
        if (c === '\\') {
          out.push(' ', ' ');
          i += 2;
          continue;
        }
        if (c === '[') inClass = true;
        else if (c === ']') inClass = false;
        if (c === '/' && !inClass) {
          out.push(' ');
          i++;
          break;
        }
        out.push(' ');
        i++;
      }
      continue;
    }

    out.push(ch);
    i++;
  }
  return out.join('');
}

const OPENERS: Record<string, string> = { '(': ')', '[': ']', '{': '}' };

/** Index của ngoặc ĐÓNG khớp `openIndex` (trên bản đã che) hoặc `-1`. */
function matchBracket(masked: string, openIndex: number): number {
  const stack: string[] = [];
  for (let i = openIndex; i < masked.length; i++) {
    const ch = masked[i];
    if (OPENERS[ch]) {
      stack.push(ch);
      continue;
    }
    if (ch === ')' || ch === ']' || ch === '}') {
      const last = stack.pop();
      if (!last || OPENERS[last] !== ch) return -1;
      if (stack.length === 0) return i;
    }
  }
  return -1;
}

/** Tách đối số MỨC NGOÀI CÙNG giữa `start` (sau `(`) và `end` (index của `)`). */
function splitTopLevelArgs(masked: string, start: number, end: number): string[] {
  const args: string[] = [];
  let depth = 0;
  let current = '';
  for (let i = start; i < end; i++) {
    const ch = masked[i];
    if (OPENERS[ch]) depth++;
    else if (ch === ')' || ch === ']' || ch === '}') depth--;
    if (ch === ',' && depth === 0) {
      args.push(current);
      current = '';
      continue;
    }
    current += ch;
  }
  args.push(current);
  // Bỏ đối số rỗng: trailing comma, `fn( )`, dòng trống.
  return args.map((arg) => arg.trim()).filter((arg) => arg !== '');
}

export interface GuardedCall {
  file: string;
  line: number;
  fn: string;
  argCount: number;
  second: string;
  snippet: string;
}

/** Mọi lời gọi trực tiếp 3 hàm cổng in trong danh sách file (đã che comment/chuỗi). */
export function findGuardedCalls(files: { path: string; source: string }[]): GuardedCall[] {
  const calls: GuardedCall[] = [];
  for (const { path, source } of files) {
    const masked = maskNonCode(source);
    for (const fn of GUARDED_FUNCTIONS) {
      const needle = `${fn}(`;
      let from = 0;
      for (;;) {
        const hit = masked.indexOf(needle, from);
        if (hit < 0) break;
        from = hit + needle.length;
        // `myEvaluatePrintFileGate(` không phải hàm được bảo vệ.
        if (hit > 0 && IDENT_CHAR.test(masked[hit - 1])) continue;

        const open = hit + fn.length;
        const close = matchBracket(masked, open);
        if (close < 0) continue; // ví dụ tên hàm xuất hiện trong type/không phải lời gọi
        const args = splitTopLevelArgs(masked, open + 1, close);
        const argCount = args.length;
        const line = masked.slice(0, hit).split('\n').length;
        calls.push({
          file: path,
          line,
          fn,
          argCount,
          second: args[1] ?? '',
          snippet: source.split('\n')[line - 1]?.trim() ?? '',
        });
      }
    }
  }
  return calls;
}

/** Lời gọi VI PHẠM: ≥2 đối số ở file không nằm trong allowlist. */
export function findVerificationCallSites(files: { path: string; source: string }[]): GuardedCall[] {
  return findGuardedCalls(files).filter(
    (call) =>
      call.argCount >= 2 && !ALLOWED_FILES.has(call.file) && !SERVER_SOURCES.some((re) => re.test(call.second)),
  );
}

function walkSourceFiles(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir)) {
    if (entry === 'node_modules' || entry === 'dist') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walkSourceFiles(full, out);
    else if (/\.(ts|tsx)$/.test(entry) && !/\.d\.ts$/.test(entry)) out.push(full);
  }
  return out;
}

function readProjectSources(): { path: string; source: string }[] {
  return walkSourceFiles(SRC_DIR).map((abs) => ({
    path: relative(ROOT, abs).split(sep).join('/'),
    source: readFileSync(abs, 'utf8'),
  }));
}

/* ── Self-test của scanner (để cổng không "xanh giả" khi scanner hỏng) ─────── */

const fake = (source: string, path = 'src/frontend/views/Fake.tsx') => [
  { path, source },
];

describe('A-8 scanner — nhận diện tham số thứ hai', () => {
  test('hai đối số ⇒ vi phạm (cùng dòng)', () => {
    const found = findVerificationCallSites(fake('const ok = evaluatePrintFileGate(items, verification);'));
    assert.equal(found.length, 1);
    assert.equal(found[0].fn, 'evaluatePrintFileGate');
    assert.equal(found[0].argCount, 2);
    assert.equal(found[0].line, 1);
  });

  test('hai đối số xuống dòng + trailing comma ⇒ vẫn vi phạm', () => {
    const source = [
      'const gate = printFileGateFields(',
      '  order.items,',
      '  { verifiedPaths: [path] },',
      ');',
    ].join('\n');
    const found = findVerificationCallSites(fake(source));
    assert.equal(found.length, 1);
    assert.equal(found[0].line, 1);
    assert.equal(found[0].argCount, 2); // trailing comma tạo đối số rỗng ⇒ bị bỏ
  });

  test('một đối số (kể cả lồng ngoặc có dấu phẩy) ⇒ KHÔNG vi phạm', () => {
    const source = [
      'canStartPrinting([{ id: "i1", name: "Trục", type: "physical" }]);',
      'canStartPrinting(buildItems(order, "a,b"));',
      'canStartPrinting([]);',
    ].join('\n');
    assert.deepEqual(findVerificationCallSites(fake(source)), []);
  });

  test('mẫu nằm trong comment/chuỗi không bị tính', () => {
    const source = [
      '// evaluatePrintFileGate(items, verification) — chỉ là ví dụ',
      '/* canStartPrinting(items, { verifiedPaths: [] }) */',
      'const hint = "printFileGateFields(items, verification)";',
      'const tpl = `canStartPrinting(${items}, verification)`;',
    ].join('\n');
    assert.deepEqual(findVerificationCallSites(fake(source)), []);
  });

  test('hàm khác có cùng hậu tố không bị tính', () => {
    const source = 'myEvaluatePrintFileGate(items, verification);\nrunCanStartPrinting(items, v);';
    assert.deepEqual(findVerificationCallSites(fake(source)), []);
  });

  test('allowlist: chuyển tiếp verification trong productionRules được phép', () => {
    const allowed = 'src/frontend/lib/productionRules.ts';
    const source = 'return evaluatePrintFileGate(items, verification).ready;';
    assert.equal(findGuardedCalls(fake(source, allowed)).length, 1);
    assert.deepEqual(findVerificationCallSites(fake(source, allowed)), []);
    // Cùng đoạn ở file KHÁC thì phải chặn.
    assert.equal(findVerificationCallSites(fake(source)).length, 1);
  });
});

describe('A-8 call-site thật trong src/**', () => {
  const sources = readProjectSources();

  test('chỉ tầng đọc RPC được ghi `printVerification` vào đơn', () => {
    const writers = sources
      .filter((file) => /\bprintVerification\s*(:(?!\s*(import\(|PrintFileVerification))|=(?!=))/.test(maskNonCode(file.source)))
      .map((file) => file.path)
      .sort();
    assert.deepEqual(writers, ['src/backend/services/workshop/queue.ts', 'src/backend/supabase/printFiles.ts']);
  });

  test('nguồn khác máy chủ vẫn bị chặn', () => {
    const fake = [{ path: 'src/x.ts', source: 'evaluatePrintFileGate(items, order.items[0].printVerification);' }];
    assert.equal(findVerificationCallSites(fake).length, 1);
  });

  test('mọi call-site production gọi 1 đối số (không truyền verification)', () => {
    const violations = findVerificationCallSites(sources);
    const detail = violations
      .map((v) => `${v.file}:${v.line} → ${v.fn}(…, …) | ${v.snippet}`)
      .join('\n');
    assert.deepEqual(violations, [], `Call-site truyền verification từ client:\n${detail}`);
  });

  test('allowlist trỏ tới file tồn tại và có lời gọi thật (không xanh giả)', () => {
    const byFile = new Map(sources.map((file) => [file.path, file.source]));
    for (const path of ALLOWED_FILES) {
      assert.ok(byFile.has(path), `Thiếu file allowlist: ${path}`);
    }
    const allowedCalls = findGuardedCalls(
      [...ALLOWED_FILES].map((path) => ({ path, source: byFile.get(path) ?? '' })),
    );
    assert.ok(
      allowedCalls.length >= 2,
      `Scanner không thấy lời gọi nào trong allowlist (${allowedCalls.length}) — scanner có thể hỏng.`,
    );
    // Nơi duy nhất được chuyển tiếp verification là wrapper canStartPrinting.
    assert.ok(
      allowedCalls.some((call) => call.fn === 'evaluatePrintFileGate' && call.argCount >= 2),
      'Wrapper canStartPrinting phải chuyển tiếp verification — nếu không, allowlist đang che nhầm.',
    );
  });

  test('có ít nhất một call-site production thật (cổng không quét rỗng)', () => {
    const productionCalls = findGuardedCalls(sources).filter(
      (call) => !ALLOWED_FILES.has(call.file),
    );
    assert.ok(productionCalls.length >= 3, `Chỉ thấy ${productionCalls.length} call-site production`);
  });
});
