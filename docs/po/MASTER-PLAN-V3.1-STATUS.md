<!-- doc-meta: status=snapshot; verified=2026-12-14; owner=lead -->
# Master Plan v3.1 — trạng thái reconcile tại `bce9154` + patch chưa commit

> **Snapshot lịch sử (2026-11-11).** Trạng thái hiện hành: xem [W0 plan](../superpowers/plans/2026-12-07-w0-money-stock-integrity.md) + [QC 2026-12-07](../review/2026-12-07-qc-qa/00-QC-REPORT.md).

> Không phải bằng chứng runtime. Trạng thái lấy từ source/commit và báo cáo agent; chưa kiểm DB/Storage thật.

## 1. Mốc

- `main` local `bce9154`, ahead `origin/main` **92**. Working tree có patch V1-GATE + W-14 + D-08 **chưa commit**. **Không push/deploy.**
- V1 contract/draft đã có; **containment P0-6/2/1/3 đã áp 12/11**; print-files/verifier chưa áp, chưa upload object.
- Tài khoản 7/7 đã rotate; admin login/logout test PASS; **owner chưa nhận file**, session đo được 0/0 nhưng không suy nguyên nhân.

## 2. Trạng thái vòng

| Vòng | Trạng thái | Ghi chú |
|---|---|---|
| V0 — quyền/lưu | **PARTIAL** | Auth rotate + admin test; owner handoff BLOCKED; A-01 cross-session chưa làm; S-05/03 blocked |
| V1 — tệp tới xưởng | **IN_REVIEW + INTEGRATED_CODE / BLOCKED_RUNTIME** | Cổng dùng chung đã code + W-14 mobile; **P0 mới: DB chưa chặn PATCH/INSERT trực tiếp**; upload/tải object + resolver catalog + signed URL chưa có |
| V2 — trạng thái/kho | **PARTIAL/INTEGRATED_CODE** | Guard index + UUID kho đã có; canonical label, COD, ledger idempotent chưa chốt |
| V3–V5 | **TODO/BLOCKED** | Chờ V1/V2; chưa mở |

## 3. Task card trọng tâm hiện tại

**V1-W02 — Private print file lifecycle**

- Current source: `docs/po/V1-PRIVATE-PRINT-FILES.md`, `docs/security/print-files-storage-policy.draft.sql`, `productionRules.ts`, `workshop/queue.ts`/`shared.ts`, `PrintJobDetail.tsx`.
- User story: khách authenticated chọn STL → upload private → order giữ ref → xưởng được gán tải signed URL → lab/admin chỉ bắt đầu in khi object hợp lệ; guest catalog vẫn checkout.
- Data contract: `printFile {source,path|productId,name,sizeBytes,contentType,checksum,verifiedAt}`; path `print/<uid>/<draft>/<uuid>`; signed URL 300s; không lưu URL.
- **Gap path-only: ĐÃ SỬA ở tầng luật (2026-11-11).** `canStartPrinting` không còn nhận `path` khác rỗng; chỉ mở khi có xác minh máy chủ (`verifiedPaths` / `verifiedCatalogProductIds`). Catalog chỉ có `productId` ⇒ `catalog_unresolved` (không qua). Chưa có dịch vụ verify ⇒ toàn bộ nấc in đang đóng có chủ đích. Còn thiếu: resolver nguồn catalog + upload/verify object thật.
- Acceptance: xem §4 V1 doc; phần runtime cần object/role thật.

## 4. Quyết định chờ owner

1. Bucket `print-files` riêng hay dùng `cad-files`; path.
2. Guest upload: V1a login-only hay V1b signed upload.
3. TUS/resumable >6MB + giới hạn 500MB.
4. Quyền xoá owner sau khi gắn đơn active.
5. COD được in trước thu tiền (chưa chốt).
6. Credential handoff vào vault; xác nhận rồi xoá file tạm.

## 4b. Bằng chứng cycle 2026-11-11 (source/unit, chưa runtime)

- `npm run lint` PASS · `npm run test:unit` 224/224 (21 test mới cho `printFileReadiness`) · `npm run build` PASS · `npm run check` 24/24.
- Đã nối: `productionRules.canStartPrinting`, lab queue + detail, admin `stageMoveOf`, `workshop/queue.updateMyOrderProgress`, `supabase/orderStatus.updateOrderStatus`.
- Tách `database.ts` → `supabase/orderStatus.ts` để giữ gate `guard-max-lines` (không nới baseline).
- Browser mock lab+admin 390/768/1440: 0 pageerror, 0 tràn, đúng khóa nấc in; chưa có object/bucket/RLS runtime (không phải VERIFIED_RUNTIME).

## 4c. Cycle NOW 2026-11-11 — kết quả

- **A SEC-GATE (read-only):** `docs/po/SEC-GATE-AUDIT-2026-11-11.md`. P0-1 xưởng PATCH thẳng nấc 3; P0-2 anon INSERT đơn tự đặt nấc/assignment/items; P1 verifier chưa có, state machine thiếu, trừ kho lặp, verification không scope item, draft Storage dựa JSONB client. Tất cả **CHƯA RUNTIME**.
- **B D-08:** `DesignerRequestsTab.tsx` (4 dòng layout) — browser mock 37/37 mỗi width 390/768/1440/1024/1280, 0 pageerror; submit/500 không báo success giả. **DONE (browser mock)**.
- **C W-14:** `QueueTab.tsx` + `QueueMobileCards.tsx` + `queueRowModel.ts`; card `<lg`, 390/768 không kéo ngang, lý do khóa inline, force-click nấc 4 không PATCH; 1440 giữ DataTable. **INTEGRATED_CODE + browser mock**.
- **D CAT-01:** `docs/po/V1-CATALOG-FILE-SOURCE-CONTRACT.md` — P0-1 không có nguồn file in; P0-2 checkout không eligibility; P0-3 xưởng không có đường đọc catalog.
- **E QA:** `docs/po/V1-QA-MATRIX.md` — 7 nhóm fixture; matrix tách unit/browser mock/API live/RLS live; nhiều dòng NOT RUN.
- **Tích hợp:** `npm run check` 24/24; lab **14/14**, admin 5/5, W-14 18/18, D-08 37/37×2; 0 pageerror; 0 tràn 390/768/1440; 0 PATCH nấc in.
- **J review + fix P1:** P1-5 (phiếu việc báo sai đơn đã vào in), P1-1 (Lưu % ghi nấc 4), P2-3 (một nguồn biên nấc) — unit 236/236; P2-1 comment. P0 DB/Storage + P1-2/P1-3/P1-4/P1-6 giữ nguyên blocker/chờ F.

## 4d. Blocker phải đóng trước đơn in thật

1. DB-level: chặn PATCH/INSERT đặt `status_stage_index>=3`/assignment khi thiếu marker server (trigger/RPC + siết INSERT).
2. Verifier server scoped theo đơn/item, truyền set vào 2 đường ghi; không nhận set từ client/JSON.
3. State machine + optimistic lock + trừ kho idempotent.
4. Hardening draft Storage (owner delete, admin select-only, MIME/ext/size) trước khi áp.
5. Resolver nguồn catalog + quyết định PO khoá kênh in vs manual review.

## 4e. Cycle 2 — P0 quyền ghi/quyền tệp + UX (2026-11-11)

- **SEC-DB (DEPLOYED-POLICY-READ, SELECT-only):** `docs/po/SEC-DB-DEPLOYED-AUDIT-2026-11-11.md`.
  - **P0-1 xác nhận**: policy `vcube_orders_workshop_update_progress` cho lab UPDATE không giới hạn cột; trigger chỉ allow-list `status/stage/layer/updated_at`; không có kiểm tệp/thứ tự nấc.
  - **P0-2 xác nhận**: `vcube_orders_guest_insert` không chặn `status/stage/assignment`; `create_order_atomic` đã deploy nhưng INSERT trực tiếp vẫn mở.
  - **P0-3 xác nhận**: `order_files` + `cad-files` read dùng `is_admin_or_lab()` ⇒ mọi lab đọc toàn bộ; thêm cửa `get_my_order_files`/`finalize_digital_delivery`.
  - **P0-5 chưa phơi**: bucket `print-files` không tồn tại.
  - **P1 drift: ĐÃ XỬ LÝ** — #14 `20261112_runtime_reconciliation.sql` gộp 6 function (5 drift + `fn_orders_stage_gate`) + containment; DB trắng `db reset` PASS.
- **Drafts:** `print-files`/verifier + Phase 1/2 đầy đủ **chưa áp**; containment đã áp ghi trong thư mục docs/security/applied (3 file ngày 12/11).
- **UX:** P1-6 drawer brief `<xl` (chat 768: 110→398px); W-14 P2 (layer progress, tap ≥44px, lý do khoá inline, bỏ duplicate hidden DOM).
- **QA:** `V1-NEGATIVE-TEST-PLAN.md` 74 test ID (25 API-live, 24 Storage-live, 15 local-DB, 10 browser-mock), tất cả **NOT RUN** runtime.
- **Gate tích hợp:** lint/build PASS, unit **236/236**, `npm run check` **24/24**; browser mock lab 14/14, admin 5/5, W-14 18/18 + P2 22/22, D-08 37/37×2, P1-6 49/49 (390/768), 35/35 (1024/1279), 13/13 (1280/1440); 0 pageerror; 0 tràn; 0 PATCH nấc in.
- **J2 review:** UX đạt; 3 P1 của draft đã sửa (một nguồn `order_print_files`, bỏ `fileVersion`, chặn grandfather `stage_policy_version`), thêm revoke helper definer; P2 defer (J2-05/06/07/08/09/10/11).
- **Sau J2/J3:** admin Kanban hiện lý do khoá inline; `PrintJobDetail` hiện tham chiếu tệp; admin dispatcher hiện điều kiện hồ sơ tệp in trước khi giao xưởng; lab queue có chip lọc “Thiếu hồ sơ (n)”. J3-01/02/03/04/05/08/10 đã sửa trong draft; J3-06/07/09 defer.
- **Vẫn BLOCKED_RUNTIME:** JWT negative tests, object/bucket, RLS Storage, direct API, verifier, catalog resolver; chưa đơn thật nào đi hết.


## 4f. W1 — containment + Admin A0 + hotfix Explore (12/11)

- **A0 Admin:** 16 route + 1 mục “sắp có”/6 nhóm; canonical `orders` (queue deep-link); một nguồn nhãn; dashboard 4 queue thay KPI doanh thu; nhãn nguồn kho/máy. `INTEGRATED_CODE` + browser mock 23/23; unit 250/250; check 24/24.
- **Security:** P0-6 + P0-2 interim + P0-1 trigger + P0-3 file/warranty **đã áp 12/11** (probe trong `W1-EXECUTION-REPORT`); Phase 1/2, print-files/verifier vẫn draft.
- **QA:** 36 test ID; local-DB harness prepared, **NOT RUN** (thiếu postgres image/CLI/config/psql).
- **Hotfix Explore:** `/explore?tag=mechanical` bị xoá URL do effect auto-reset khi `isEmptyCatalog` true tạm thời. Đã bỏ effect, thêm CTA “Xoá bộ lọc”; verify local + sandbox 390/768/1440, 0 pageerror.
- **Review W1:** RV-01/02/03/05/07/09/10 đã sửa; RV-04/06 defer; RV-08 note A0 phụ thuộc W2. Uncomment PHASE 2A; unit 251.
- **Vẫn BLOCKED_RUNTIME:** P0-6/1/2/3 chưa chạy negative test; P0-4/5/7..13 chưa code.

## 5. Việc độc lập có thể làm trong lúc chờ

- Login-before-upload UX mock (không ghi DB).
- Lab queue mobile card 390/768.
- Designer requests mobile quote input / empty/error.
- Storefront 6-tab preview, admin menu search/breadcrumb (nếu chưa làm).
- Không tuyên bố upload/thanh toán đã chạy khi policy/credential chưa có.
