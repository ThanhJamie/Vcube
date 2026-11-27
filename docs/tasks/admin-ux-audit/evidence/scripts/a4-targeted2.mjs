import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3075';
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`;
const SHOTS = '/tmp/opencode/a4-shots';
fs.mkdirSync(SHOTS, { recursive: true });
const browser = await chromium.launch({ executablePath: EXE, headless: true });
const report = { base: BASE, generatedAt: new Date().toISOString(), checks: {} };

async function ctxPage(width = 1440, role = 'full') {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 900 : 1100 } });
  await ctx.addInitScript(
    ([r]) => {
      sessionStorage.setItem('vcube_demo_role', 'admin');
      sessionStorage.setItem('vcube_demo_admin_role', r);
    },
    [role]
  );
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  return { ctx, page, errs };
}
const mainText = (page) => page.evaluate(() => document.querySelector('main')?.innerText.replace(/\s+/g, ' ') ?? '');

// ---------- orders detail, take 2 ----------
{
  const { ctx, page, errs } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/orders`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Điều Phối Trạm In'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await page.locator('button:visible', { hasText: /Danh Sách Đơn & Điều Phối/ }).first().click();
  await page.waitForTimeout(700);
  // detail button on DEMO-ORD-0003 card
  const card = page.locator('main div').filter({ hasText: /DEMO-ORD-0003/ }).last();
  const detailBtn = card.locator('button', { hasText: /Chi tiết/ }).first();
  const clicked = (await detailBtn.count()) > 0;
  if (clicked) await detailBtn.click();
  await page.waitForTimeout(1000);
  const dialog = page.locator('[role=dialog]:visible').last();
  const dialogCount = await page.locator('[role=dialog]:visible').count();
  const dialogText = dialogCount ? (await dialog.innerText()).replace(/\s+/g, ' ') : '';
  const dButtons = dialogCount ? await dialog.locator('button:visible').allInnerTexts() : [];
  report.checks.ordersDetail = {
    detailButtonClicked: clicked,
    visibleDialogs: dialogCount,
    dialogHead: dialogText.slice(0, 220),
    buttons: dButtons.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean),
    hasConfirmPayment: /Xác nhận đã nhận tiền/.test(dialogText),
    hasRefund: /Hoàn tiền/.test(dialogText),
    hasStageButtons: /Lùi 1 nấc|Tiếp|Chuyển nấc/.test(dialogText),
    qcReadOnly: /admin chỉ đọc/.test(dialogText),
    qcPassVisible: /Xác nhận QC Đạt/.test(dialogText),
    qcPassDisabled: dialogCount
      ? await dialog.locator('button', { hasText: /Xác nhận QC Đạt/ }).first().isDisabled().catch(() => null)
      : null,
    amountInputValue: dialogCount
      ? await dialog.locator('input[type=number]').first().inputValue().catch(() => null)
      : null,
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/orders-1440-detail.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  report.checks.ordersDetail.escCloses = (await page.locator('[role=dialog]:visible').count()) === 0;
  await ctx.close();
}

// ---------- products delete confirm via aria-label ----------
{
  const { ctx, page, errs } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/products`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Thêm Sản Phẩm Mới'), null, { timeout: 20000 });
  await page.waitForTimeout(800);
  const del = page.locator('main table tbody tr button[aria-label^="Xoá"]').first();
  const hasDel = (await del.count()) > 0;
  if (hasDel) {
    await del.click();
    await page.waitForTimeout(500);
  }
  const dlg = page.locator('[role=dialog]:visible').last();
  const dText = (await page.locator('[role=dialog]:visible').count()) ? (await dlg.innerText()).replace(/\s+/g, ' ') : '';
  report.checks.productsDelete = {
    hasDeleteAction: hasDel,
    dialogText: dText.slice(0, 240),
    hasReasonField: (await dlg.locator('textarea').count().catch(() => 0)) > 0,
    confirmLabels: (await dlg.locator('button:visible').allInnerTexts().catch(() => [])).map((s) => s.trim()),
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/products-1440-delete-confirm.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  report.checks.productsDelete.escCloses = (await page.locator('[role=dialog]:visible').count()) === 0;
  await ctx.close();
}

// ---------- products publish guard: change status select draft->published on pending row ----------
{
  const { ctx, page, errs } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/products`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Thêm Sản Phẩm Mới'), null, { timeout: 20000 });
  await page.waitForTimeout(900);
  const statusSelects = page.locator('main table tbody tr select');
  const n = await statusSelects.count();
  const values = [];
  for (let i = 0; i < Math.min(n, 7); i += 1) values.push(await statusSelects.nth(i).inputValue());
  report.checks.productsStatus = {
    rowCount: n,
    values,
    statusFilterPresent: await page.locator('main select[aria-label*="trạng thái" i], main select[data-filter="status"]').count(),
    filterSelectCount: await page.locator('main > div select, main form select').count(),
    pageErrors: errs,
  };
  await ctx.close();
}

// ---------- designers pending filter & actions ----------
{
  const { ctx, page, errs } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/designers`, { waitUntil: 'commit' });
  await page.waitForTimeout(1800);
  const chip = page.locator('main button', { hasText: /^Chờ duyệt$/ }).first();
  const hasChip = (await chip.count()) > 0;
  if (hasChip) {
    await chip.click();
    await page.waitForTimeout(600);
  }
  const t = await mainText(page);
  const cardButtons = await page.evaluate(() =>
    [...document.querySelectorAll('main button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter(Boolean)
  );
  report.checks.designersPending = {
    hasPendingChip: hasChip,
    cardActions: cardButtons.filter((s) => /Cấu Hình|Duyệt|Từ chối|Từ Chối|Xác minh|Xác Minh|Đình chỉ|Thăng Hạng/.test(s)),
    hasApproveAction: cardButtons.some((s) => /^(Duyệt|Phê duyệt|Xác minh|Xác Minh)/.test(s)),
    hasRejectAction: cardButtons.some((s) => /^(Từ chối|Từ Chối)/.test(s)),
    realFilterChips: (t.match(/Tất cả \d*|Đã duyệt|Chờ duyệt|Tạm dừng/g) || []).slice(0, 6),
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/designers-1440-pending.png` });
  await ctx.close();
}

// ---------- customers KYC tab ----------
{
  const { ctx, page, errs } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/users`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Quản Trị Khách Hàng'), null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  const kycTab = page.locator('main button', { hasText: /Hồ Sơ KYC/ }).first();
  await kycTab.click();
  await page.waitForTimeout(900);
  const t = await mainText(page);
  const rows = await page.evaluate(() => [...document.querySelectorAll('main table tbody tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ').slice(0, 120)));
  const rowButtons = await page.evaluate(() => [...document.querySelectorAll('main table tbody tr button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()));
  report.checks.customersKyc = {
    kycRows: rows.length,
    rowButtons,
    hasApprove: rowButtons.some((s) => /Duyệt/.test(s)),
    rejectInModalOnly: /Từ Chối KYC/.test(t),
    ndaActionOnCustomerTab: /Ghi NDA Đã Ký/.test(t),
    snippet: t.slice(0, 220),
    pageErrors: errs,
  };
  // click approve to see if confirm appears
  const approveBtn = page.locator('main table tbody tr button', { hasText: /^Duyệt$/ }).first();
  if (await approveBtn.count()) {
    await approveBtn.click();
    await page.waitForTimeout(800);
    const d = page.locator('[role=dialog]:visible');
    report.checks.customersKyc.approveImmediate = {
      dialogShown: (await d.count()) > 0,
      dialogText: (await d.count()) ? (await d.last().innerText()).replace(/\s+/g, ' ').slice(0, 200) : null,
      toastShown: /DEMO|đã duyệt|Đã duyệt/i.test(await mainText(page)),
    };
    await page.screenshot({ path: `${SHOTS}/customers-1440-kyc.png` });
    await page.keyboard.press('Escape');
  } else {
    await page.screenshot({ path: `${SHOTS}/customers-1440-kyc.png` });
  }
  await ctx.close();
}

// ---------- quote-calc: fill inputs, see if number produced ----------
{
  const { ctx, page, errs } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/quote-calc`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Dự Toán BOM'), null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  const before = await mainText(page);
  const missingBefore = (before.match(/Chưa đủ cấu hình để tính giá — \d+ thông số còn thiếu/) || [null])[0];
  const leftInputs = await page.locator('main input[type=number]').count();
  // fill the fabrication inputs (first 4 numeric inputs on the left column)
  const labels = await page.evaluate(() =>
    [...document.querySelectorAll('main input')].slice(0, 40).map((i) => ({
      type: i.type,
      ph: i.placeholder?.slice(0, 30),
      id: i.id?.slice(0, 40),
      name: i.name?.slice(0, 30),
    }))
  );
  const fillTargets = page.locator('main input[type=number]');
  const cnt = await fillTargets.count();
  const filled = [];
  for (let i = 0; i < Math.min(cnt, 4); i += 1) {
    const el = fillTargets.nth(i);
    if (await el.isEditable().catch(() => false)) {
      await el.fill(String([120, 3, 1, 15][i] ?? 10));
      filled.push(await el.getAttribute('placeholder'));
    }
  }
  await page.waitForTimeout(900);
  const after = await mainText(page);
  const missingAfter = (after.match(/Chưa đủ cấu hình để tính giá — \d+ thông số còn thiếu/) || [null])[0];
  const totals = [...after.matchAll(/(?:GIÁ XUẤT XƯỞNG|TỔNG[^:]{0,30}|Lợi nhuận[^:]{0,10})[^0-9—]{0,12}([0-9][0-9.,]{4,})\s*₫/g)].map((m) => m[0]).slice(0, 6);
  report.checks.quoteCalc = {
    missingBefore,
    missingAfter,
    numberInputs: leftInputs,
    inputMeta: labels.slice(0, 8),
    filledCount: filled.length,
    totalsFound: totals,
    stillDash: /—/.test(after),
    hasDisabledLegacyHint: /đã ngừng dùng/i.test(after),
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/quote-calc-filled-1440.png` });
  // check tab 1 legacy fields disabled
  await page.goto(`${BASE}/admin/pricing`, { waitUntil: 'commit' });
  await page.waitForTimeout(1800);
  const pricingText = await mainText(page);
  report.checks.quoteCalc.legacyFieldsInFormula = {
    disabledHint: (pricingText.match(/[^.]{0,90}đã ngừng dùng[^.]{0,60}/i) || [null])[0],
    disabledInputs: await page.evaluate(() =>
      [...document.querySelectorAll('main input, main select, main textarea')]
        .filter((i) => i.disabled || i.readOnly)
        .map((i) => ({ id: i.id || i.name, aria: i.getAttribute('aria-label'), value: i.value }))
        .slice(0, 10)
    ),
  };
  await page.screenshot({ path: `${SHOTS}/pricing-1440-legacy-disabled.png` });
  await ctx.close();
}

// ---------- focus ring (proper :focus-visible) ----------
{
  const { ctx, page } = await ctxPage(1440);
  await page.goto(`${BASE}/admin/overview`, { waitUntil: 'commit' });
  await page.waitForTimeout(1800);
  const stops = [];
  for (let i = 0; i < 12; i += 1) {
    await page.keyboard.press('Tab');
    stops.push(
      await page.evaluate(() => {
        const el = document.activeElement;
        if (!el) return null;
        const cs = getComputedStyle(el);
        return {
          tag: el.tagName.toLowerCase(),
          label: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 32),
          focusVisible: el.matches(':focus-visible'),
          boxShadow: cs.boxShadow.slice(0, 70),
          outline: `${cs.outlineStyle}/${cs.outlineWidth}`,
        };
      })
    );
  }
  report.checks.focusRing = { stops, visibleRingCount: stops.filter((s) => s && (s.boxShadow !== 'none' || !s.outline.startsWith('none'))).length, totalStops: stops.length };
  await ctx.close();
}

// ---------- mobile: drawer label focus + small targets on orders dispatcher ----------
{
  const { ctx, page } = await ctxPage(390);
  await page.goto(`${BASE}/admin/orders`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Điều Phối Trạm In'), null, { timeout: 20000 });
  await page.waitForTimeout(900);
  await page.locator('button:visible', { hasText: /Danh Sách Đơn & Điều Phối/ }).first().click();
  await page.waitForTimeout(800);
  const targets = await page.evaluate(() => {
    const main = document.querySelector('main');
    return [...main.querySelectorAll('button, select')]
      .map((e) => {
        const r = e.getBoundingClientRect();
        return { label: (e.getAttribute('aria-label') || e.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 26), h: Math.round(r.height), w: Math.round(r.width) };
      })
      .filter((e) => e.h > 0 && e.h < 44);
  });
  report.checks.mobileTargetsOrders = { under44Count: targets.length, samples: targets.slice(0, 8) };
  await page.screenshot({ path: `${SHOTS}/orders-390-dispatcher.png` });
  await ctx.close();
}

fs.writeFileSync('/tmp/opencode/a4-targeted2.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2).slice(0, 14000));
await browser.close();
