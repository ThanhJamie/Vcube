import { chromium } from 'playwright-core';
import fs from 'node:fs';
const BASE = 'http://127.0.0.1:3075';
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`;
const SHOTS = '/tmp/opencode/a4-shots';
const browser = await chromium.launch({ executablePath: EXE, headless: true });
const out = {};

async function pageFor(width = 1440, role = 'full') {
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
const mt = (page) => page.evaluate(() => document.querySelector('main')?.innerText.replace(/\s+/g, ' ') ?? '');

// orders detail (correct label)
{
  const { ctx, page, errs } = await pageFor(1440);
  await page.goto(`${BASE}/admin/orders`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Điều Phối Trạm In'), null, { timeout: 20000 });
  await page.waitForTimeout(600);
  await page.locator('button:visible', { hasText: /Danh Sách Đơn & Điều Phối/ }).first().click();
  await page.waitForTimeout(800);
  const btn = page.locator('button:visible', { hasText: /Chi tiết & thanh toán/ }).first();
  const n = await btn.count();
  if (n) await btn.click();
  await page.waitForTimeout(1200);
  const dlg = page.locator('dialog:visible').last();
  const dCount = await page.locator('dialog:visible').count();
  const dText = dCount ? (await dlg.innerText()).replace(/\s+/g, ' ') : '';
  out.ordersDetail = {
    detailButtonFound: Boolean(n),
    dialogs: dCount,
    head: dText.slice(0, 240),
    buttons: dCount ? (await dlg.locator('button:visible').allInnerTexts()).map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean) : [],
    hasConfirmPayment: /Xác nhận đã nhận tiền/.test(dText),
    hasRefund: /Hoàn tiền/.test(dText),
    stageButtonsEnabled: dCount
      ? await dlg.locator('button[aria-pressed], button').evaluateAll((els) => els.filter((e) => /^\d+$/.test((e.textContent || '').trim())).length)
      : null,
    qcReadOnlyNote: /admin chỉ đọc/.test(dText),
    qcPassVisible: /Xác nhận QC Đạt/.test(dText),
    qcPassDisabled: dCount ? await dlg.locator('button', { hasText: /Xác nhận QC Đạt/ }).first().isDisabled().catch(() => null) : null,
    qcInputDisabled: dCount ? await dlg.locator('input').first().isDisabled().catch(() => null) : null,
    amountPrefill: dCount ? await dlg.locator('input[type=number]').first().inputValue().catch(() => null) : null,
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/orders-1440-detail.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(400);
  out.ordersDetail.escCloses = (await page.locator('dialog:visible').count()) === 0;
  await ctx.close();
}

// quote-calc exact missing list
{
  const { ctx, page, errs } = await pageFor(1440);
  await page.goto(`${BASE}/admin/quote-calc`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Dự Toán BOM'), null, { timeout: 20000 });
  await page.waitForTimeout(1200);
  const read = async () => {
    const t = await mt(page);
    const idx = t.indexOf('còn thiếu');
    return {
      missingSentence: idx > -1 ? t.slice(Math.max(0, idx - 120), idx + 40) : null,
      missingCount: (t.match(/Chưa đủ cấu hình[^—]*—\s*(\d+)\s*thông số còn thiếu/) || [])[1] ?? null,
      hasMoneyTotal: /(GIÁ XUẤT XƯỞNG|TỔNG CHI PHÍ|LỢI NHUẬN)/.test(t),
      dashCount: (t.match(/—/g) || []).length,
    };
  };
  const before = await read();
  // list the missing bullets
  const missingItems = await page.evaluate(() =>
    [...document.querySelectorAll('main li')].map((li) => li.textContent.replace(/\s+/g, ' ').trim()).filter((s) => /tab 1|ô nhập bên trái|tab 2|tab 3/.test(s)).slice(0, 12)
  );
  // fill manual inputs
  await page.locator('#bom-weight').fill('120');
  await page.locator('#bom-hours').fill('3');
  await page.locator('#bom-quantity').fill('1');
  await page.locator('#bom-markup').fill('15').catch(() => {});
  await page.waitForTimeout(900);
  const after = await read();
  out.quoteCalc = {
    before,
    after,
    missingItems,
    inputsFilled: ['weight=120', 'hours=3', 'quantity=1', 'markup=15'],
    producedPrice: after.hasMoneyTotal,
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/quote-calc-filled-1440.png` });
  await ctx.close();
}

// partners: which tab content is actually shown by default (discriminate by unique body copy)
for (const width of [1440, 390]) {
  const { ctx, page, errs } = await pageFor(width);
  await page.goto(`${BASE}/admin/partners`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Quản Trị Mạng Lưới'), null, { timeout: 20000 });
  await page.waitForTimeout(900);
  const probe = async () =>
    page.evaluate(() => {
      const t = document.querySelector('main')?.innerText.replace(/\s+/g, ' ') ?? '';
      const activeTab = [...document.querySelectorAll('main button')].find((b) => b.getAttribute('aria-selected') === 'true' || /bg-primary/.test(b.className) && /Danh Sách Xưởng|Đội Máy|Tồn Kho Nhựa|Đối Tác/.test(b.textContent));
      return {
        tabLabels: [...document.querySelectorAll('main button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter((s) => /Danh Sách Xưởng|Đội Máy|Tồn Kho Nhựa|Đối Tác/.test(s)),
        activeTab: activeTab ? activeTab.textContent.replace(/\s+/g, ' ').trim() : null,
        hasPartnersTableHeaders: /Đối tác|Vùng|SLA/.test(t) && /Thêm Đối Tác/.test(t),
        hasWorkshopApproval: /Đình Chỉ|Xem Đội Máy|Chờ duyệt/.test(t) && /Xưởng|Duyệt/.test(t),
        hasFleetCards: /Biên Chế Máy Mới|Đặt Bận|Bảo Trì/.test(t),
        snippetTail: t.slice(500, 900),
      };
    });
  const initial = await probe();
  await page.locator('button:visible', { hasText: /Danh Sách Xưởng/ }).first().click();
  await page.waitForTimeout(800);
  const afterWorkshops = await probe();
  out[`partners-${width}`] = { initial, afterWorkshops, pageErrors: errs };
  await page.screenshot({ path: `${SHOTS}/partners-${width}-default-tab.png` });
  await ctx.close();
}

fs.writeFileSync('/tmp/opencode/a4-targeted3.json', JSON.stringify(out, null, 2));
console.log(JSON.stringify(out, null, 2));
await browser.close();
