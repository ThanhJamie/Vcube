/**
 * Trigger giá sàn (SQL) phải dùng cùng con số dự phòng và cùng khoá cấu hình với client, nếu
 * không sẽ từ chối đơn hợp lệ. Hành vi thật kiểm ở `tests/sql/test_price_floor.sql`.
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_SALES_RULES } from '../../src/backend/supabase/database';

const sql = readFileSync('supabase/migrations/20261114_w21_containment.sql', 'utf8');
const fn = sql.slice(sql.indexOf('function public.fn_orders_price_floor'), sql.indexOf('create trigger trg_orders_price_floor'));

test('phi ship va nguong mien phi du phong khop DEFAULT_SALES_RULES', () => {
  const { standardShippingFee: fee, freeShippingThreshold: threshold } = DEFAULT_SALES_RULES;
  assert.match(fn, new RegExp(`standardShippingFee'\\)\\), ${fee}\\), ${fee}\\)`));
  assert.match(fn, new RegExp(`freeShippingThreshold'\\)\\), ${threshold}\\), ${threshold}\\)`));
});

test('doc dung khoa cau hinh giam gia ma PDP/Personalize dung', () => {
  for (const key of ['volumeDiscounts', 'discountPercent', 'economyDiscountPercent']) assert.match(fn, new RegExp(`'${key}'`));
});
