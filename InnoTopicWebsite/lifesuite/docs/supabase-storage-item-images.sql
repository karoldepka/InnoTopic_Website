-- Public, content-addressed image bucket for item HTML (see
-- src/app/libs/AppFedSharedSupabase/item-images/item-images.ts).
--
-- Object path: {ownerFirebaseUid}/{sha256-of-bytes}.{ext}
--   * public read: plain <img src> URLs work in every view, with no signed-URL expiry, so the
--     1-year Cache-Control set on upload and the app's cache-first service worker are both valid
--     indefinitely (the name is the content hash; a URL can never change content).
--   * privacy: anyone holding a URL can view that image. URLs are unguessable without already
--     having the image bytes (SHA-256), but they are not access-controlled - don't put images
--     here that must stay private even if a URL leaks.
--   * writes: only into your own {uid}/ folder. No UPDATE/DELETE policy - objects are immutable.
--
-- Same auth caveat as odm_items (docs/odm-postgres-schema.sql): Firebase JWTs bridged into
-- Supabase resolve to the `anon` role, so the policy targets anon too; a truly anonymous request
-- has no `sub` and can never match a folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'item-images',
  'item-images',
  true,
  20 * 1024 * 1024,
  array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/svg+xml', 'image/avif', 'image/bmp']
)
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "Users can upload item images into their own folder" on storage.objects;
create policy "Users can upload item images into their own folder"
  on storage.objects
  for insert
  to authenticated, anon
  with check (
    bucket_id = 'item-images'
    and (storage.foldername(name))[1] = (select auth.jwt() ->> 'sub')
  );
