-- =====================================================================================
-- Conta APSO: foto de perfil
-- Rode DEPOIS do schema.sql e do 002_minecraft_link.sql (os dois ficam no repositório do
-- Peppa Client). Cole no SQL Editor do Supabase e clique em Run. Pode rodar de novo.
--
-- Como funciona:
--  - As fotos ficam no Storage, no bucket público "avatars", em  avatars/<id da conta>/<arquivo>.
--  - Cada pessoa só envia, troca ou apaga arquivos dentro da PRÓPRIA pasta.
--  - Limite de 1 MB por arquivo, só PNG, JPEG ou WebP (o site já manda 256×256 em WebP).
--  - A coluna profiles.avatar_path guarda o caminho do arquivo dentro do bucket (ex.: "<id>/1733080000.webp").
--  - Sem foto (avatar_path vazio), os apps mostram a cabeça da skin do Minecraft (mc_uuid ou mc_name),
--    e se não tiver nick, a inicial do apelido.
--
-- Para mostrar a foto em outro app (Peppa Client, Concord…):
--   https://nqcxmgevgdkaeoafnboz.supabase.co/storage/v1/object/public/avatars/<avatar_path>
-- =====================================================================================

-- ---------------------------------------------------------------- coluna no perfil
alter table public.profiles add column if not exists avatar_path text;

alter table public.profiles drop constraint if exists profiles_avatar_path_own;
alter table public.profiles add constraint profiles_avatar_path_own check (
    avatar_path is null
    or (avatar_path ~ '^[0-9a-f-]{36}/[A-Za-z0-9._-]{1,64}$' and split_part(avatar_path, '/', 1) = id::text)
);

-- os apps podem mudar o nick do launcher e a foto (o resto continua só pelo servidor)
grant update (mc_name, avatar_path) on public.profiles to authenticated;

-- ---------------------------------------------------------------- bucket
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 1048576, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update
    set public = excluded.public,
        file_size_limit = excluded.file_size_limit,
        allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------- regras do bucket
-- (o bucket é público: qualquer um vê uma foto pelo link, mas ninguém lista os arquivos)
drop policy if exists "avatars: ver os meus" on storage.objects;
create policy "avatars: ver os meus" on storage.objects
    for select to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars: enviar na minha pasta" on storage.objects;
create policy "avatars: enviar na minha pasta" on storage.objects
    for insert to authenticated
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars: trocar os meus" on storage.objects;
create policy "avatars: trocar os meus" on storage.objects
    for update to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text)
    with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);

drop policy if exists "avatars: apagar os meus" on storage.objects;
create policy "avatars: apagar os meus" on storage.objects
    for delete to authenticated
    using (bucket_id = 'avatars' and (storage.foldername(name))[1] = auth.uid()::text);
