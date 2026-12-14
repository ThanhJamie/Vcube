-- =============================================================================
-- CHỈ ĐỌC — tìm tệp số đang gắn sai chủ (DB-1). Không sửa/xoá gì.
-- Chạy trong SQL Editor; 0 dòng ở cả hai truy vấn = không có dữ liệu sai.
-- =============================================================================

-- 1) digital_assets sai chủ: sản phẩm không còn, tệp của người không phải chủ sản phẩm
--    (và không phải admin), hoặc đường dẫn nằm ngoài thư mục của chủ tệp.
select da.id, da.product_id, p.name as product_name, p.designer_id as product_owner,
       da.designer_id as asset_owner, up.role as asset_owner_role,
       da.storage_path, da.created_at
  from public.digital_assets da
  left join public.products p on p.id = da.product_id
  left join public.user_profiles up on up.id = da.designer_id
 where p.id is null
    or (up.role is distinct from 'admin'
        and (p.designer_id is distinct from da.designer_id
             or position('..' in da.storage_path) > 0
             or not (da.storage_path like 'cad/' || da.designer_id || '/%'
                     or da.storage_path like 'digital/' || da.designer_id || '/%')))
 order by da.created_at;

-- 2) order_files ĐÃ CẤP cho người mua mà không còn hồ sơ tệp hợp lệ tương ứng — xem từng dòng
--    rồi thu hồi (revoked_at) nếu đúng là tệp lạ: người mua vẫn tải được cho tới khi thu hồi.
select f.id, f.order_id, f.product_id, p.designer_id as product_owner,
       f.storage_path, f.created_at
  from public.order_files f
  left join public.products p on p.id = f.product_id
 where f.revoked_at is null
   and not exists (
     select 1
       from public.digital_assets da
       left join public.user_profiles up on up.id = da.designer_id
      where da.product_id = f.product_id
        and da.storage_path = f.storage_path
        and (up.role = 'admin'
             or (da.designer_id = p.designer_id
                 and (da.storage_path like 'cad/' || da.designer_id || '/%'
                      or da.storage_path like 'digital/' || da.designer_id || '/%'))))
 order by f.created_at;
