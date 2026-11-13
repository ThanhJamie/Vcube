-- =============================================================================
-- VCUBE — APPLIED 2026-11-12: B-5 designer upload ảnh listing
-- Bucket: product-images (public read, admin write sẵn có)
-- Rollback: drop policy vcube_product_images_designer_rw
-- =============================================================================
begin;

drop policy if exists vcube_product_images_designer_rw on storage.objects;
create policy vcube_product_images_designer_rw on storage.objects
  for all to authenticated
  using (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  )
  with check (
    bucket_id = 'product-images'
    and (storage.foldername(name))[1] = (select auth.uid())::text
  );

commit;
