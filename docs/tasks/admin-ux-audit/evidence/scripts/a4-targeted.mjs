import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3075';
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`;
const SHOTS = process.env.SHOTS || '/tmp/opencode/a4-shots';
fs.mkdirSync(SHOTS, { recursive: true });

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const report = { base: BASE, generatedAt: new Date().toISOString(), checks: {} };

async function newCtx(width = 1440, adminRole = 'full') {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 900 : 1100 } });
  await ctx.addInitScript(
    ([role]) => {
      sessionStorage.setItem('vcube_demo_role', 'admin');
      sessionStorage.setItem('vcube_demo_admin_role', role);
    },
    [adminRole]
  );
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  return { ctx, page, errs };
}

const txt = (page) => page.evaluate(() => document.querySelector('main')?.innerText.replace(/\s+/g, ' ') ?? '');
const clickText = async (page, re) => {
  const loc = page.locator('button:visible, a:visible').filter({ hasText: re }).first();
  if (await loc.count()) {
    await loc.click();
    return true;
  }
  return false;
};

// ---------- 1. Orders dispatcher ----------
{
  const { ctx, page, errs } = await newCtx(1440);
  await page.goto(`${BASE}/admin/orders`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Điều Phối Trạm In'), null, { timeout: 20000 });
  await page.waitForTimeout(500);
  await clickText(page, /Danh Sách Đơn & Điều Phối/);
  await page.waitForTimeout(700);
  const cards = await page.evaluate(() => {
    const out = [];
    for (const el of document.querySelectorAll('main .grid > div')) {
      const t = el.innerText?.replace(/\s+/g, ' ').trim();
      if (t && /DEMO-ORD-/.test(t)) out.push(t.slice(0, 260));
    }
    return out;
  });
  const dispatchText = await txt(page);
  const assignedCard = cards.find((c) => c.includes('DEMO-ORD-0003')) ?? null;
  report.checks.ordersDispatcher = {
    cardCount: cards.length,
    cards,
    assignedOrderCard: assignedCard,
    assignedCardLabeledUnassigned: assignedCard ? /Chưa phân bổ/.test(assignedCard) : null,
    assignedCardShowsWorkshopHint: assignedCard ? /Trạm in|Xưởng in|DEMO|Hiền|Hà|workshop/i.test(assignedCard) : null,
    counterText: (dispatchText.match(/\d+ đơn chưa phân bổ/) || [null])[0],
    banner: (dispatchText.match(/Đơn trong mock state [^.]*\./) || [null])[0],
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/orders-1440-dispatcher.png`, fullPage: false });

  // open detail of assigned order
  const detailBtn = page.locator('button:visible').filter({ hasText: /Chi tiết/ }).first();
  if (await detailBtn.count()) {
    await detailBtn.click();
    await page.waitForTimeout(900);
    const modal = page.locator('[role=dialog]').first();
    const modalText = (await modal.count()) ? (await modal.innerText()).replace(/\s+/g, ' ') : '';
    const buttons = await modal.locator('button:visible').allInnerTexts().catch(() => []);
    report.checks.ordersDetail = {
      modalPresent: Boolean(await modal.count()),
      buttons: buttons.map((s) => s.replace(/\s+/g, ' ').trim()).filter(Boolean).slice(0, 30),
      hasConfirmPayment: /Xác nhận đã nhận tiền/.test(modalText),
      hasRefund: /Hoàn tiền/.test(modalText),
      hasAssign: /Phân bổ|Cập nhật/.test(modalText),
      qcReadOnlyNote: /admin chỉ đọc/.test(modalText),
      qcPassButton: /Xác nhận QC Đạt/.test(modalText),
      qcPassDisabled: await modal.locator('button', { hasText: /Xác nhận QC Đạt/ }).first().isDisabled().catch(() => null),
      snippet: modalText.slice(0, 300),
      pageErrors: errs,
    };
    await page.screenshot({ path: `${SHOTS}/orders-1440-detail.png` });
    // Esc closes?
    await page.keyboard.press('Escape');
    await page.waitForTimeout(400);
    report.checks.ordersDetail.escClosesModal = !(await modal.isVisible().catch(() => false));
  }
  await ctx.close();
}

// ---------- 2. Partners default tab / workshop approval ----------
for (const width of [1440, 390]) {
  const { ctx, page, errs } = await newCtx(width);
  await page.goto(`${BASE}/admin/partners`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Quản Trị Mạng Lưới'), null, { timeout: 20000 });
  await page.waitForTimeout(600);
  const before = await txt(page);
  const activeTab = await page.evaluate(() => {
    for (const b of document.querySelectorAll('main button')) {
      const s = getComputedStyle(b);
      const cls = b.className || '';
      if (/Danh Sách Xưởng|Đội Máy|Tồn Kho Nhựa|Đối Tác/.test(b.textContent || '') && (cls.includes('bg-primary') || cls.includes('text-primary-fg'))) {
        return { label: b.textContent.replace(/\s+/g, ' ').trim(), cls: cls.slice(0, 80) };
      }
      void s;
    }
    return null;
  });
  const approved = await clickText(page, /Danh Sách Xưởng/);
  await page.waitForTimeout(700);
  const after = await txt(page);
  report.checks[`partners-${width}`] = {
    urlPath: new URL(page.url()).pathname,
    h1: await page.locator('h1').first().innerText(),
    defaultContentHead: before.slice(0, 180),
    defaultShowsPartnersTable: /Đối tác xưởng|Đối Tác \(DB\)/.test(before),
    defaultShowsWorkshopApproval: /Chờ duyệt|Phê duyệt|Duyệt xưởng/i.test(before.slice(0, 900)) && /Đình Chỉ|Đã duyệt/.test(before),
    activeTabButton: activeTab,
    workshopTabClicked: approved,
    workshopTabHead: after.slice(0, 260),
    pendingWorkshopsVisible: /Chờ duyệt/.test(after),
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/partners-${width}-default-tab.png` });
  await ctx.close();
}

// ---------- 3. quote-calc ----------
{
  const { ctx, page, errs } = await newCtx(1440);
  await page.goto(`${BASE}/admin/quote-calc`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Dự Toán BOM'), null, { timeout: 20000 });
  await page.waitForTimeout(900);
  const t = await txt(page);
  const activeTab = await page.evaluate(() => {
    const el = document.querySelector('[role=tab][aria-selected=true]');
    return el ? el.textContent.replace(/\s+/g, ' ').trim() : null;
  });
  const pricePattern = /([0-9][0-9.,]{4,})\s*₫/g;
  const prices = [...t.matchAll(pricePattern)].map((m) => m[1]).slice(0, 8);
  report.checks.quoteCalc = {
    urlPath: new URL(page.url()).pathname,
    h1: await page.locator('h1').first().innerText(),
    activePricingTab: activeTab,
    panelBanner: /DANH MỤC & ĐỊNH GIÁ/.test(t),
    headingDuplicated: /Quản Trị Bảng Giá, Nhựa In, Máy In/.test(t),
    showsPrices: prices,
    missingListHead: (t.match(/Thiếu[^.]{0,220}/) || [null])[0],
    mentionsDisabledSource: /đã ngừng dùng|không dùng|disabled/i.test(t),
    noNumberReason: /—/.test(t),
    snippet: t.slice(0, 420),
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/quote-calc-1440.png` });
  await ctx.close();
}

// ---------- 4. products filter / publish / delete confirm ----------
{
  const { ctx, page, errs } = await newCtx(1440);
  await page.goto(`${BASE}/admin/products`, { waitUntil: 'commit' });
  await page.waitForFunction(() => document.querySelector('main')?.innerText.includes('Thêm Sản Phẩm Mới'), null, { timeout: 20000 });
  await page.waitForTimeout(800);
  const body = await txt(page);
  const filterLabels = await page.evaluate(() =>
    [...document.querySelectorAll('main select, main input')].map((e) => ({
      tag: e.tagName.toLowerCase(),
      label: (e.getAttribute('aria-label') || e.name || '').slice(0, 40),
    }))
  );
  const statusFilter = await page.evaluate(() => {
    const labels = [...document.querySelectorAll('main label, main legend, main span, main p')]
      .map((e) => e.textContent.replace(/\s+/g, ' ').trim())
      .filter((s) => s.length < 50);
    return labels.filter((s) => /trạng thái|chờ duyệt|duyệt/i.test(s)).slice(0, 10);
  });
  const rows = await page.evaluate(() =>
    [...document.querySelectorAll('main table tbody tr')].map((tr) => tr.innerText.replace(/\s+/g, ' ').slice(0, 110))
  );
  // status values in row selects
  const rowSelects = await page.evaluate(() =>
    [...document.querySelectorAll('main table tbody tr select')].map((s) => ({
      value: s.value,
      options: [...s.options].map((o) => o.textContent.trim()),
      height: Math.round(s.getBoundingClientRect().height),
    }))
  );
  // delete confirm
  let deleteConfirm = null;
  const delBtn = page.locator('main table tbody tr button').filter({ hasText: /Xóa|Xoá/ }).first();
  if (await delBtn.count()) {
    await delBtn.click();
    await page.waitForTimeout(400);
    deleteConfirm = await page.evaluate(() => {
      const d = document.querySelector('[role=dialog]');
      return d ? { text: d.innerText.replace(/\s+/g, ' ').slice(0, 200), hasReasonField: Boolean(d.querySelector('textarea')) } : null;
    });
    await page.screenshot({ path: `${SHOTS}/products-1440-delete-confirm.png` });
    await page.keyboard.press('Escape');
  } else {
    // open first row menu/action
    const anyAction = page.locator('main table tbody tr button').first();
    if (await anyAction.count()) {
      const labels = await page.locator('main table tbody tr button').allInnerTexts();
      deleteConfirm = { note: 'no delete button found', rowButtonLabels: labels.slice(0, 10) };
    }
  }
  report.checks.products = {
    h1: await page.locator('h1').first().innerText(),
    hasStatusFilterText: statusFilter,
    filters: filterLabels.slice(0, 8),
    rowCount: rows.length,
    rows: rows.slice(0, 6),
    rowStatusSelects: rowSelects.slice(0, 3),
    deleteConfirm,
    listHeadingCount: /Danh sách/.test(body),
    pageErrors: errs,
  };
  await ctx.close();
}

// ---------- 5/6. designers KYC, customers actions ----------
for (const [sec, shot] of [['designers', 'designers'], ['users', 'customers']]) {
  const { ctx, page, errs } = await newCtx(1440);
  await page.goto(`${BASE}/admin/${sec}`, { waitUntil: 'commit' });
  await page.waitForFunction(
    (s) => document.querySelector('main')?.innerText.length > 200 || document.querySelector('main')?.innerText.includes('Quản Trị'),
    sec,
    { timeout: 20000 }
  ).catch(() => {});
  await page.waitForTimeout(900);
  const t = await txt(page);
  const actionTexts = await page.evaluate(() =>
    [...document.querySelectorAll('main button:not([disabled])')]
      .map((b) => b.textContent.replace(/\s+/g, ' ').trim())
      .filter(Boolean)
      .slice(0, 40)
  );
  report.checks[sec === 'designers' ? 'designers' : 'customers'] = {
    h1: await page.locator('h1').first().innerText(),
    tabs: await page.evaluate(() => [...document.querySelectorAll('main button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter((s) => /Hồ Sơ|Lệnh Rút|Doanh thu|B2B|NDA|RFQ|KYC/.test(s)).slice(0, 10)),
    hasApproveKyc: /Duyệt|Phê duyệt|xác minh|Xác Minh/i.test(t),
    approveRejectButtons: actionTexts.filter((s) => /Duyệt|Từ chối|Từ Chối|KYC|xác minh/i.test(s)),
    hasNdaAction: /Ghi NDA|Thu Hồi NDA/.test(t),
    hasPromote: /Cấp quyền nhà thiết kế|Thăng Hạng|cấp quyền/i.test(t),
    snippet: t.slice(0, 300),
    pageErrors: errs,
  };
  await page.screenshot({ path: `${SHOTS}/${shot}-1440.png` });
  await ctx.close();
}

// ---------- 7. same panel / label sources ----------
{
  const { ctx, page, errs } = await newCtx(1440);
  const map = {};
  for (const sec of ['materials', 'hardware', 'pricing', 'quote-calc', 'inventory']) {
    await page.goto(`${BASE}/admin/${sec}`, { waitUntil: 'commit' });
    await page.waitForTimeout(1400);
    map[sec] = await page.evaluate(() => ({
      h1: document.querySelector('h1')?.textContent?.trim(),
      h2s: [...document.querySelectorAll('main h2, main h3')].map((e) => e.textContent.replace(/\s+/g, ' ').trim()).slice(0, 6),
      banner: /DANH MỤC & ĐỊNH GIÁ/.test(document.querySelector('main')?.innerText || ''),
      activeTab: document.querySelector('[role=tab][aria-selected=true]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
      urlHasTab: new URL(location.href).searchParams.has('tab'),
      inventoryKpi: /TỔNG GIÁ TRỊ TỒN KHO/.test(document.querySelector('main')?.innerText || ''),
    }));
  }
  report.checks.samePanel = { map, pageErrors: errs };
  await ctx.close();
}

// ---------- 8. alias deep links ----------
{
  const { ctx, page, errs } = await newCtx(1440);
  const aliases = ['/admin/queue', '/admin/workshops', '/admin/customers', '/admin/pricing-engine', '/admin/pricing-setup', '/admin/cost-rules', '/admin/group0-overview'];
  const rows = [];
  for (const p of aliases) {
    await page.goto(`${BASE}${p}`, { waitUntil: 'commit' });
    await page.waitForTimeout(1400);
    rows.push(
      await page.evaluate((p) => ({
        requested: p,
        urlPath: location.pathname,
        h1: document.querySelector('h1')?.textContent?.trim(),
        breadcrumb: document.querySelector('header')?.innerText.replace(/\s+/g, ' ').trim().slice(0, 110),
        activeNav: document.querySelector('[aria-current=page]')?.textContent.replace(/\s+/g, ' ').trim(),
        activeTab: document.querySelector('[role=tab][aria-selected=true]')?.textContent.replace(/\s+/g, ' ').trim() ?? null,
        notFound: /Không tìm thấy mục/.test(document.querySelector('main')?.innerText || ''),
      }), p)
    );
  }
  report.checks.aliases = { rows, pageErrors: errs };
  await ctx.close();
}

// ---------- 9. subroles ----------
{
  const rows = [];
  for (const [role, path] of [['catalog', 'pricing'], ['finance', 'orders'], ['ops', 'users'], ['support', 'designers'], ['catalog', 'materials']]) {
    const { ctx, page, errs } = await newCtx(1440, role);
    await page.goto(`${BASE}/admin/${path}`, { waitUntil: 'commit' });
    await page.waitForTimeout(1400);
    rows.push(
      await page.evaluate(([role, path]) => ({
        role,
        path: `/${'admin'}/${path}`,
        h1: document.querySelector('h1')?.textContent?.trim(),
        denied: /Không có quyền xem mục/.test(document.querySelector('main')?.innerText || ''),
        visibleNav: [...document.querySelectorAll('nav button')].map((b) => b.textContent.replace(/\s+/g, ' ').trim()).filter((s) => s && s.length < 40),
        snippet: document.querySelector('main')?.innerText.replace(/\s+/g, ' ').slice(0, 160),
      }), [role, path])
    );
    report.checks.subroles = { rows, pageErrors: errs };
    await ctx.close();
  }
  const { ctx, page } = await newCtx(390, 'catalog');
  await page.goto(`${BASE}/admin/pricing`, { waitUntil: 'commit' });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${SHOTS}/subrole-403-390.png` });
  await ctx.close();
}

// ---------- 10. keyboard / focus / drawer ----------
{
  const { ctx, page } = await newCtx(1440);
  await page.goto(`${BASE}/admin/overview`, { waitUntil: 'commit' });
  await page.waitForTimeout(1800);
  const tabStops = [];
  for (let i = 0; i < 8; i += 1) {
    await page.keyboard.press('Tab');
    tabStops.push(
      await page.evaluate(() => {
        const el = document.activeElement;
        const cs = getComputedStyle(el);
        return {
          tag: el?.tagName?.toLowerCase(),
          label: (el?.getAttribute('aria-label') || el?.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 30),
          focusVisible: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0,
          outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`,
          boxShadow: cs.boxShadow.slice(0, 60),
        };
      })
    );
  }
  report.checks.keyboardDesktop = { tabStops };
  await ctx.close();
}
{
  const { ctx, page } = await newCtx(390);
  await page.goto(`${BASE}/admin/overview`, { waitUntil: 'commit' });
  await page.waitForTimeout(1500);
  const hasOpenBtn = await page.getByRole('button', { name: 'Mở điều hướng' }).count();
  if (hasOpenBtn) {
    await page.getByRole('button', { name: 'Mở điều hướng' }).click();
    await page.waitForTimeout(500);
  }
  const drawerVisible = await page.evaluate(() => {
    const navs = [...document.querySelectorAll('[role=dialog], aside, nav')];
    return navs.some((n) => n.getBoundingClientRect().width > 200 && n.innerText.includes('Tổng quan'));
  });
  await page.screenshot({ path: `${SHOTS}/mobile-drawer-390.png` });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(500);
  const afterEsc = await page.evaluate(() => {
    const navs = [...document.querySelectorAll('[role=dialog], aside, nav')];
    return navs.some((n) => n.getBoundingClientRect().width > 200 && n.innerText.includes('Tổng quan'));
  });
  report.checks.keyboardMobile = { hasOpenBtn: Boolean(hasOpenBtn), drawerVisible, escClosesDrawer: !afterEsc };
  await ctx.close();
}

// ---------- mobile table evidence ----------
{
  const { ctx, page } = await newCtx(390);
  await page.goto(`${BASE}/admin/products`, { waitUntil: 'commit' });
  await page.waitForTimeout(2000);
  const t = await page.evaluate(() => {
    const table = document.querySelector('main table');
    const wrap = table?.parentElement;
    return {
      tablePresent: Boolean(table),
      wrapClientW: wrap?.clientWidth ?? null,
      wrapScrollW: wrap?.scrollWidth ?? null,
      horizontalDrag: (wrap?.scrollWidth ?? 0) > (wrap?.clientWidth ?? 0) + 1,
      cardMode: /data-card|card-mode/.test(wrap?.className || ''),
      firstRowCells: [...(table?.querySelectorAll('tbody tr:first-child td') || [])].map((td) => td.innerText.replace(/\s+/g, ' ').slice(0, 20)),
      visibleColumns: [...(table?.querySelectorAll('thead th') || [])].map((th) => th.innerText.replace(/\s+/g, ' ').slice(0, 20)),
    };
  });
  report.checks.mobileProductsTable = t;
  await page.screenshot({ path: `${SHOTS}/products-390-table.png` });
  await ctx.close();
}

fs.writeFileSync('/tmp/opencode/a4-targeted.json', JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2).slice(0, 12000));
await browser.close();
