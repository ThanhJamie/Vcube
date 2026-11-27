import { chromium } from 'playwright-core';
import fs from 'node:fs';

const BASE = process.env.BASE || 'http://127.0.0.1:3075';
const EXE = `${process.env.HOME}/.cache/ms-playwright/chromium-1254/chrome-linux64/chrome`;
const OUT = process.env.OUT || '/tmp/opencode/a4-admin-matrix.json';

const SECTIONS = [
  { id: 'overview', label: 'Tổng quan', marker: 'Việc cần xử lý hôm nay' },
  { id: 'orders', label: 'Đơn hàng & điều phối', marker: 'Điều Phối Trạm In' },
  { id: 'users', label: 'Khách hàng', marker: 'Quản Trị Khách Hàng, NDA' },
  { id: 'designers', label: 'Nhà thiết kế & bản quyền', marker: 'Quản Trị Nhà Thiết Kế' },
  { id: 'products', label: 'Sản phẩm & catalog', marker: 'Thêm Sản Phẩm Mới' },
  { id: 'partners', label: 'Xưởng in đối tác', marker: 'Quản Trị Mạng Lưới Xưởng In & Đội Máy' },
  { id: 'machines', label: 'Máy in nền tảng', marker: 'Quản Trị Mạng Lưới Xưởng In & Đội Máy' },
  { id: 'inventory', label: 'Kho xưởng', marker: 'TỔNG GIÁ TRỊ TỒN KHO' },
  { id: 'materials', label: 'Kho catalog · Nhựa & Resin', marker: 'BỘ MÁY TÍNH CHI PHÍ IN 3D' },
  { id: 'hardware', label: 'Kho catalog · Phụ kiện', marker: 'BỘ MÁY TÍNH CHI PHÍ IN 3D' },
  { id: 'pricing', label: 'Công thức giá', marker: 'BỘ MÁY TÍNH CHI PHÍ IN 3D' },
  { id: 'quote-calc', label: 'Báo giá dự toán', marker: 'BỘ MÁY TÍNH CHI PHÍ IN 3D' },
  { id: 'storefront', label: 'Trang chủ & nội dung', marker: 'Quản Trị Nội Dung Trang Chủ' },
  { id: 'seo', label: 'SEO', marker: 'Quản Trị SEO Toàn Diện' },
  { id: 'settings', label: 'Cài đặt hệ thống', marker: 'Cài Đặt Hệ Thống / Pháp Lý' },
  { id: 'audit-log', label: 'Nhật ký thay đổi', marker: 'Nhật ký thay đổi cấu hình' },
];
const VIEWPORTS = [390, 768, 1440];

const browser = await chromium.launch({ executablePath: EXE, headless: true });
const results = [];

async function measure(page) {
  return page.evaluate(() => {
    const docW = document.documentElement.scrollWidth;
    const bodyW = document.body ? document.body.scrollWidth : 0;
    const offenders = [];
    for (const el of document.body.querySelectorAll('*')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0 && r.right > window.innerWidth + 1) {
        offenders.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.className || '').toString().slice(0, 70),
          right: Math.round(r.right),
          text: (el.textContent || '').replace(/\s+/g, ' ').slice(0, 40),
        });
      }
    }
    offenders.sort((a, b) => b.right - a.right);
    const h1 = document.querySelector('h1')?.textContent?.trim() ?? null;
    const crumb = document.querySelector('header')?.innerText?.replace(/\s+/g, ' ').trim() ?? null;
    const active = document.querySelector('[aria-current="page"]')?.textContent?.replace(/\s+/g, ' ').trim() ?? null;
    const mainEl = document.querySelector('main') || document.body;
    const mainText = mainEl.innerText.replace(/\s+/g, ' ');
    const alerts = [...document.querySelectorAll('[role=alert]')].map((e) => e.textContent.replace(/\s+/g, ' ').trim().slice(0, 90));
    const tables = document.querySelectorAll('main table').length;
    const tabEls = [...document.querySelectorAll('[role=tab]')];
    const tabs = tabEls.map((e) => ({
      label: e.textContent.replace(/\s+/g, ' ').trim().slice(0, 30),
      selected: e.getAttribute('aria-selected'),
    }));
    const interactive = [...mainEl.querySelectorAll('button, a[href], select, input, textarea')]
      .filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 0 && r.height > 0 && !e.closest('[aria-hidden="true"]');
      })
      .map((e) => {
        const r = e.getBoundingClientRect();
        return {
          tag: e.tagName.toLowerCase(),
          label: (e.getAttribute('aria-label') || e.textContent || e.getAttribute('placeholder') || '').replace(/\s+/g, ' ').trim().slice(0, 30),
          h: Math.round(r.height),
          w: Math.round(r.width),
          visible: true,
        };
      });
    const smallTargets = interactive.filter((e) => e.h > 0 && e.h < 44 && e.tag === 'button');
    const cta = interactive.find((e) => e.tag === 'button' && e.label.length > 3) ?? null;
    const tablesScrolling = [...mainEl.querySelectorAll('table')].map((t) => {
      const p = t.parentElement;
      return { scrollW: p?.scrollWidth ?? 0, clientW: p?.clientWidth ?? 0, scrolls: (p?.scrollWidth ?? 0) > (p?.clientWidth ?? 0) + 1 };
    });
    const skeleton = Boolean(
      document.querySelector('[aria-busy="true"], .animate-pulse, [role=status]')
    );
    return {
      h1,
      crumb,
      active,
      mainTextLen: mainText.length,
      mainHead: mainText.slice(0, 160),
      alerts,
      tables,
      tabs,
      interactiveCount: interactive.length,
      smallButtonCount: smallTargets.length,
      smallButtonSamples: smallTargets.slice(0, 6),
      cta,
      docW,
      bodyW,
      innerW: window.innerWidth,
      overflow: docW > window.innerWidth + 1 || bodyW > window.innerWidth + 1,
      overflowOffenders: offenders.slice(0, 4),
      tablesScrolling,
      skeleton,
      emptyState: /Chưa có|Không tìm thấy|không có .*nào/i.test(mainText),
    };
  });
}

for (const width of VIEWPORTS) {
  const ctx = await browser.newContext({ viewport: { width, height: width === 390 ? 900 : 1000 } });
  await ctx.addInitScript(() => {
    sessionStorage.setItem('vcube_demo_role', 'admin');
    sessionStorage.setItem('vcube_demo_admin_role', 'full');
  });
  const page = await ctx.newPage();
  const pageErrors = [];
  const consoleErrors = [];
  page.on('pageerror', (e) => pageErrors.push(String(e).slice(0, 240)));
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text().slice(0, 200));
  });

  for (const sec of SECTIONS) {
    pageErrors.length = 0;
    consoleErrors.length = 0;
    let res = null;
    let gotoError = null;
    try {
      res = await page.goto(`${BASE}/admin/${sec.id}`, { waitUntil: 'commit', timeout: 45000 });
    } catch (e) {
      gotoError = String(e).slice(0, 160);
    }
    const earlySkeleton = await page
      .evaluate(() => Boolean(document.querySelector('.animate-pulse, [aria-busy="true"]')))
      .catch(() => null);
    let timedOut = false;
    await page
      .waitForFunction(
        (m) => document.querySelector('main')?.innerText?.includes(m),
        sec.marker,
        { timeout: 20000 }
      )
      .catch(() => {
        timedOut = true;
      });
    await page.waitForTimeout(400);
    const m = await measure(page);
    const navLabel = m.active;
    results.push({
      section: sec.id,
      expectedLabel: sec.label,
      viewport: width,
      httpStatus: res?.status() ?? null,
      gotoError,
      panelPresent: !timedOut,
      marker: sec.marker,
      h1: m.h1,
      breadcrumb: m.crumb,
      activeNav: navLabel,
      labelConsistent: {
        h1: m.h1 === sec.label,
        activeNav: navLabel === sec.label,
        breadcrumbHasTitle: typeof m.crumb === 'string' ? m.crumb.includes(sec.label) : null,
      },
      pageErrorCount: pageErrors.length,
      pageErrors: [...pageErrors],
      consoleErrorCount: consoleErrors.length,
      consoleErrors: consoleErrors.slice(0, 3),
      overflow: m.overflow,
      docWidth: m.docW,
      innerWidth: m.innerW,
      overflowOffenders: m.overflowOffenders,
      tables: m.tables,
      tablesScrolling: m.tablesScrolling,
      tabs: m.tabs,
      alerts: m.alerts,
      emptyStateText: m.emptyState,
      skeletonAtLoad: earlySkeleton,
      interactiveCount: m.interactiveCount,
      smallButtonCount: m.smallButtonCount,
      smallButtonSamples: m.smallButtonSamples,
      primaryCta: m.cta,
      mainHead: m.mainHead,
    });
  }

  // Subrole 403 cases (mock only)
  const subroleCases = [
    { role: 'catalog', path: 'pricing', expect: 'denied' },
    { role: 'finance', path: 'orders', expect: 'allowed' },
    { role: 'ops', path: 'users', expect: 'denied' },
  ];
  for (const c of subroleCases) {
    await ctx.addInitScript(
      ([r]) => {
        sessionStorage.setItem('vcube_demo_role', 'admin');
        sessionStorage.setItem('vcube_demo_admin_role', r);
      },
      [c.role]
    );
    const p2 = await ctx.newPage();
    const errs = [];
    p2.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
    await p2.goto(`${BASE}/admin/${c.path}`, { waitUntil: 'networkidle' });
    await p2.waitForTimeout(700);
    const m = await measure(p2);
    results.push({
      section: `subrole-403:${c.role}->/${c.path}`,
      expectedLabel: c.expect,
      viewport: width,
      panelPresent: m.mainTextLen > 0,
      h1: m.h1,
      breadcrumb: m.crumb,
      activeNav: m.active,
      denied: /Không có quyền xem mục/.test(m.mainHead + '') || /Không có quyền xem mục/.test(m.alerts.join(' ') + m.mainHead),
      overflow: m.overflow,
      pageErrorCount: errs.length,
      pageErrors: errs,
      alerts: m.alerts,
      mainHead: m.mainHead,
      smallButtonCount: m.smallButtonCount,
    });
    await p2.close();
  }

  await ctx.close();
}

fs.writeFileSync(OUT, JSON.stringify({ base: BASE, generatedAt: new Date().toISOString(), results }, null, 2));
const sum = {
  combos: results.filter((r) => !r.section.startsWith('subrole')).length,
  subrole: results.filter((r) => r.section.startsWith('subrole')).length,
  pageErrors: results.reduce((n, r) => n + (r.pageErrorCount || 0), 0),
  overflow: results.filter((r) => r.overflow).length,
  panelMissing: results.filter((r) => r.panelPresent === false).length,
  labelMismatch: results.filter((r) => !r.section.startsWith('subrole') && !(r.labelConsistent?.h1 && r.labelConsistent?.activeNav && r.labelConsistent?.breadcrumbHasTitle)).length,
};
console.log(JSON.stringify(sum, null, 2));
console.log('WRITE', OUT);
await browser.close();
