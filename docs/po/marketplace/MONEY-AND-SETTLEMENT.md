<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=po-discovery -->
# MONEY & SETTLEMENT — hiện trạng và mô hình đích

> Source: `src/backend/services/orderMoney.ts`, `orderService.ts`, `src/types/orderRecords.ts`,
> `src/backend/supabase/mappers.ts`, migration `20260901_baseline_schema.sql`, `20261112_runtime_reconciliation.sql`,
> `20261114_w21_containment.sql`.
> Không có giao dịch thật/đối soát runtime trong tài liệu này.

## 1. Hiện trạng dữ liệu tiền

| Nơi lưu | Trường | Ý nghĩa hiện tại |
|---|---|---|
| `orders` | `total_amount`, `shipping_fee`, `subtotal_amount`, `vat_amount`, `vat_percent_snapshot` | Tổng khách trả + VAT tách |
| `orders` | `platform_fee_percent_snapshot`, `platform_fixed_fee_snapshot`, `platform_fee_amount` | Phí nền tảng (tính từ `order_items`) |
| `orders` | `workshop_payout_amount/status/paid_at/paid_by` | Phần xưởng + trạng thái chi |
| `orders` | `designer_payout_amount/status/paid_at/paid_by` | Phần designer + trạng thái chi |
| `order_items` | `seller_type`, `fulfillment`, `unit_price`, `line_total`, `workshop_commission_percent_snapshot`, `royalty_percent_snapshot`, `workshop_payout_amount`, `designer_payout_amount`, `platform_fee_amount` | Snapshot tiền từng dòng |
| *derived* | `Order.money` (`OrderMoneySnapshot`) | **Read model suy ra** khi đọc đơn (`mappers.ts:424` → `rowToOrderMoney`); **không** có cột `orders.money` |
| `payment_transactions` | `transaction_id` UNIQUE, `amount`, **`payment_gateway`** (baseline `850-859`; TS map `gateway` ở `orderRecords.ts:145`), `payload`, `status` | Giao dịch thu tiền |
| `designer_payout_info` | bank/tax (1-1 designer) | Thông tin nhận tiền, **không phải số dư** |

## 2. Công thức hiện tại (`computeOrderMoney`)

- **Dòng in:** `platform_fee_amount = line_total × workshopCommissionPercent`; `workshop_payout_amount = line_total − platform_fee`; **`designer_payout_amount = null`** (comment: “chỉ royalty cho file số”).
- **Dòng file số:** `designer_payout_amount = line_total × royalty%`; `platform_fee_amount = line_total × marketplaceFee%`; `workshop_payout_amount = null`.
- `shipping_fee` cộng vào payout xưởng khi đơn có dòng in.
- Thiếu cấu hình (commission/royalty/marketplace fee) ⇒ trường `null` + `missing` list, **không bịa 0**.

### Hệ quả nghiệp vụ (P0)

Brief PO nói designer bán **cả bản in** và nhận phần quyền thiết kế. Source hiện **không trả designer đồng nào cho dòng in** — chỉ trả cho file số. Nếu giữ nguyên, mô hình “designer → VCUBE → xưởng → khách” không có thu nhập cho designer ở kênh in.
→ **NEED PO** trước khi build settlement: designer hưởng % trên giá in, phí thiết kế cố định/item, hay chỉ hưởng kênh file số?

## 3. Luồng thu tiền hiện tại

1. Checkout (client) tính tiền, lưu `orders` + `order_items` + snapshot. `orders.pricing_source` mặc định
   **`'legacy'`** (`20261112_runtime_reconciliation.sql:1051`); trigger `fn_orders_digital_price` (#16,
   `20261114_w21_containment.sql:10-40`) ép giá kênh **tệp số**: dòng digital phải khớp
   `products.price_digital` (lệch >0,5đ ⇒ `22023`) và gán `server` (toàn digital) / `mixed` (digital +
   dòng in); kênh in/thiếu dữ liệu ⇒ giữ `legacy`. #16 cũng thêm `fn_orders_insert_guard` chặn INSERT
   đơn ở `paid`/`stage>0` (`:192-209`).
2. Admin xác nhận thủ công (`OrderService.confirmManualPayment`, 4 bước client-side; RPC `confirm_payment_atomic` đã deploy, chỉ admin/service, idempotent theo `transaction_id`).
3. `payment_status='paid'`, `payment.isPaid=true`, stage `max(cur,1)`; nếu có dòng digital ⇒ `finalize_digital_delivery` tạo `order_files` idempotent.
4. Payout chỉ là **trạng thái** trên `orders` (`unpaid/paid/partial`) — không có giao dịch chi, không có kỳ đối soát.

## 4. Phân biệt nghĩa tiền (đích)

| Khái niệm | Định nghĩa | Hiện có? |
|---|---|---|
| Đã thu | Tiền khách đã thanh toán hợp lệ, gắn giao dịch | Một phần (`payment_status`, `payment_transactions`) |
| Phải trả designer | Nghĩa vụ phát sinh khi item được bán/hoàn tất theo policy | Có số `designer_payout_amount` nhưng **chỉ file số** |
| Phải trả xưởng | Phần xưởng theo job (gồm ship nếu thỏa thuận) | Có số, chưa có ledger |
| Phí VCUBE | Phần nền tảng giữ lại | Có số `platform_fee_amount` |
| Khả dụng | Đã trừ pending/refund, được rút | **Không có** |
| Đã chi | Có giao dịch chi + chứng từ | **Không có** (chỉ cờ `paid`) |
| Hoàn/điều chỉnh | Credit note/refund làm giảm nghĩa vụ | **Không có** |

## 5. Mô hình đích đề xuất (conceptual, chưa phải schema)

1. **`money_events`/ledger** (append-only): `id`, `order_id`, `order_item_id`, `party` (`customer|designer|workshop|platform`), `kind` (`charge|refund|payout_accrual|payout|adjustment|fee`), `amount`, `status` (`pending|posted|void`), `idempotency_key UNIQUE`, `created_by`, `created_at`, `ref`.
2. **Settlement period:** kỳ đối soát, tổng hợp theo party; trạng thái `draft|approved|paid`; chứng từ.
3. **Payout request:** designer/xưởng yêu cầu ≤ available; admin finance duyệt; provider thực chi (nếu có).
4. **Refund/cancel:** tạo event điều chỉnh, không sửa dòng lịch sử; đơn cancelled không cộng doanh thu.
5. **Định nghĩa KPI:** “tiền đã thu” chỉ từ `payment_transactions status=paid`; “doanh thu” tách khỏi “đã thu”; COD còn phải thu để riêng; refund trừ đúng item.

## 6. Gap P0/P1

| ID | Gap | Impact |
|---|---|---|
| M-01 | Dòng in không có thu nhập designer | Không đúng lời hứa 4 vai trò; designer không muốn bán bản in |
| M-02 | Không có ledger/idempotency chi tiền | Nguy cơ trả 2 lần/không đối soát được; retry |
| M-03 | `payout_status='paid'` không có giao dịch/chứng từ | UI có thể báo “đã trả” sai |
| M-04 | Không có refund/cancel writer | Không xử lý được ngoại lệ |
| M-05 | Không có available/pending | Designer/xưởng không biết rút được bao nhiêu |
| M-06 | Kênh **in** chưa bị ép giá máy chủ (`pricing_source='legacy'` cho đơn có dòng in; chỉ kênh tệp số được F0/#16 kiểm giá) | Giá dòng in vẫn do client khai tới khi có quote server (F3) |
| M-07 | VAT/hoá đơn chưa có chứng từ | Legal/finance chưa đối soát được |

## 7. Câu hỏi PO/Finance

1. Designer hưởng phần nào trên **dòng in**?
2. Tỷ lệ platform fee cho in và cho file số có tách không?
3. Ai giữ tiền ship; xưởng hay VCUBE giao?
4. Kỳ settlement (tuần/tháng), ngưỡng rút tối thiểu?
5. Refund trước/sau payout: điều chỉnh kỳ sau hay thu hồi?
6. Đơn COD: khi nào ghi “đã thu”, ai đối soát?
7. Provider payout/e-invoice nào được duyệt?
