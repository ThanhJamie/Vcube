/**
 * Unit test — M5-01b: admin pipeline/nav MỘT nguồn (mock phase, live giữ nguyên hành vi).
 *
 * Vì sao quan trọng: màn admin từng có bảng nấc RIÊNG (`KANBAN_STAGES` + `STATUS_BY_STAGE`)
 * lệch cả nhãn lẫn nấc so với pipeline khách/xưởng (`MES_PIPELINE_STAGES`), nên cùng một đơn
 * hiện "nấc 4 Đang in" ở admin nhưng "nấc 5 Đang in" ở màn khách. Test này khoá BA thứ:
 *   1. NGUỒN NHÃN: 8 cột Kanban admin lấy nguyên id/nhãn/icon/nấc từ `MES_PIPELINE_STAGES`.
 *   2. MAPPING: nấc 0..7 → `orders.status` là nghịch đảo của `stageIndexFromStatus`, và biên
 *      thanh toán/tệp in vẫn ở nấc 3 (không đổi hành vi ghi DB).
 *   3. NAV: nhãn "Cài đặt hệ thống" của sidebar/tab/breadcrumb/h1 cùng một nguồn; panel khớp
 *      cụm "Cài đặt Hệ Thống / Pháp Lý".
 *
 * Giới hạn đã biết: kiểm tra helper + văn bản nguồn, KHÔNG render React; nhánh dựng động vẫn
 * cần browser check (M5-02).
 */
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import {
  MES_PIPELINE_STAGES,
  stageIndexFromStatus,
} from '../../src/frontend/components/OrderProgress';
import {
  KANBAN_STAGES,
  STATUS_BY_STAGE_INDEX,
} from '../../src/frontend/stores/useProductionStore';
import { PRINTING_STAGE_INDEX } from '../../src/lib/printFileReadiness';

const read = (rel: string): string => readFileSync(join(process.cwd(), rel), 'utf8');

const group5Src = read('src/frontend/components/admin/groups/Group5ProductionPanel.tsx');
const storeSrc = read('src/frontend/stores/useProductionStore.ts');
const adminViewSrc = read('src/frontend/views/AdminDashboardView.tsx');
const sidebarSrc = read('src/frontend/components/admin/AdminSidebar.tsx');
const settingsSrc = read('src/frontend/components/admin/AdminSettingsPanel.tsx');

describe('Pipeline 8 nấc — admin đọc CHUNG nguồn MES', () => {
  test('KANBAN_STAGES là chiếu của MES_PIPELINE_STAGES, đúng 8 nấc', () => {
    assert.equal(KANBAN_STAGES.length, 8);
    assert.equal(KANBAN_STAGES.length, MES_PIPELINE_STAGES.length);
    KANBAN_STAGES.forEach((stage, index) => {
      const mes = MES_PIPELINE_STAGES[index];
      assert.equal(stage.index, index);
      assert.equal(stage.id, mes.id);
      assert.equal(stage.step, mes.step);
      assert.equal(stage.label, mes.label);
      assert.equal(stage.shortLabel, mes.shortLabel);
      assert.equal(stage.icon, mes.icon);
    });
  });

  test('không còn bảng nhãn/nấc Kanban thứ hai', () => {
    // Store: chỉ còn metadata admin (màu/vai trò), nhãn chiếu từ MES.
    assert.ok(storeSrc.includes('MES_PIPELINE_STAGES.map'));
    assert.ok(!storeSrc.includes('labelVi'));
    assert.ok(!storeSrc.includes('STATUS_BY_STAGE:'));
    // Panel: xếp nấc bằng helper chung, không tự suy từ bảng key riêng.
    assert.ok(group5Src.includes("from '../../OrderProgress'"));
    assert.ok(group5Src.includes('stageIndexFromStatus(order.status)'));
    assert.ok(!group5Src.includes('STAGE_KEY_BY_STATUS'));
    assert.ok(!/label:\s*'[1-8]\./.test(group5Src));
  });
});

describe('8 nấc → orders.status (nghịch đảo stageIndexFromStatus)', () => {
  test('mỗi nấc ghi đúng status; nấc 2–3 dùng chung processing (enum DB)', () => {
    assert.equal(STATUS_BY_STAGE_INDEX.length, 8);
    // Nấc 2/3 không có status riêng trong enum DB ⇒ đọc lại rơi về 1; đơn thật luôn có
    // status_stage_index nên nấc hiển thị vẫn đúng.
    const collapsedByStatus: Record<number, number> = { 2: 1, 3: 1 };
    STATUS_BY_STAGE_INDEX.forEach((status, index) => {
      assert.equal(
        stageIndexFromStatus(status),
        collapsedByStatus[index] ?? index,
        `nấc ${index} (${status})`,
      );
    });
    assert.equal(STATUS_BY_STAGE_INDEX[4], 'printing');
    assert.equal(STATUS_BY_STAGE_INDEX[5], 'post_processing');
    assert.equal(STATUS_BY_STAGE_INDEX[6], 'packaging');
    assert.equal(STATUS_BY_STAGE_INDEX[7], 'shipping');
  });

  test('biên vào sản xuất vẫn ở nấc 3 (live gate không đổi)', () => {
    assert.equal(PRINTING_STAGE_INDEX, 3);
    assert.equal(MES_PIPELINE_STAGES[PRINTING_STAGE_INDEX].id, 'heating');
    assert.equal(STATUS_BY_STAGE_INDEX[PRINTING_STAGE_INDEX], 'processing');
    assert.ok(group5Src.includes('STATUS_BY_STAGE_INDEX[stage.index]'));
  });
});

describe('Nav/breadcrumb/h1 một nguồn — "Cài đặt hệ thống"', () => {
  test('sidebar, tab và panel cùng cụm nhãn', () => {
    assert.ok(sidebarSrc.includes("label: 'Cài đặt hệ thống'"));
    // Tab lấy nhãn từ CHÍNH nguồn nav, không tự đặt "Cài đặt xưởng in".
    assert.ok(adminViewSrc.includes("findAdminNavEntry('settings')?.item.label"));
    assert.ok(!adminViewSrc.includes('Cài đặt xưởng in'));
    assert.ok(settingsSrc.includes("'Cài Đặt Hệ Thống / Pháp Lý'"));
  });

  test('breadcrumb + h1 đọc từ nav entry canonical', () => {
    assert.ok(adminViewSrc.includes('findAdminNavEntry(activeSection)'));
    assert.ok(adminViewSrc.includes('<h1 className="sr-only">{currentMeta.title}</h1>'));
    assert.ok(adminViewSrc.includes('Laytr1x / {currentMeta.group}'));
  });
});
