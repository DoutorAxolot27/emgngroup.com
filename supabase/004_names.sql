-- =====================================================================================
-- Conta APSO: nome de exibição livre e troca do nome de usuário com limite
-- Rode DEPOIS do schema.sql, do 002_minecraft_link.sql (repositório do Peppa Client) e do
-- 003_avatars.sql. Cole no SQL Editor do Supabase e clique em Run. Pode rodar de novo.
--
-- Como funciona:
--  - display_name: o nome que aparece para as pessoas. Livre (1 a 32 caracteres), pode repetir.
--    Vazio = os apps mostram o username.
--  - username: o @ único, usado para adicionar amigos. Só muda pela função change_username():
--      * depois de trocar, a pessoa tem 1 hora para trocar de novo (até 3 trocas no total),
--        caso mude de ideia;
--      * passado isso, a próxima troca só 30 dias depois da última.
--  - Quem tem o ✓ do Minecraft fica com o username igual ao nick do jogo (regra do 002),
--    então não troca o username por aqui. O nome de exibição pode trocar à vontade.
--  - Ninguém pode pegar o nick verificado de outra pessoa.
-- =====================================================================================

-- ---------------------------------------------------------------- nome de exibição
alter table public.profiles add column if not exists display_name text;

alter table public.profiles drop constraint if exists profiles_display_name_ok;
alter table public.profiles add constraint profiles_display_name_ok check (
    display_name is null
    or (char_length(btrim(display_name)) between 1 and 32 and display_name !~ '[[:cntrl:]]')
);

-- os apps podem mudar: nick do launcher, foto e nome de exibição (o resto só pelo servidor)
grant update (mc_name, avatar_path, display_name) on public.profiles to authenticated;

-- ---------------------------------------------------------------- histórico de trocas
create table if not exists public.username_changes (
    id         bigint generated always as identity primary key,
    user_id    uuid not null references public.profiles (id) on delete cascade,
    old_name   text not null,
    new_name   text not null,
    changed_at timestamptz not null default now()
);
create index if not exists username_changes_user on public.username_changes (user_id, changed_at desc);

alter table public.username_changes enable row level security;
drop policy if exists "trocas: ver as minhas" on public.username_changes;
create policy "trocas: ver as minhas" on public.username_changes
    for select to authenticated using (user_id = auth.uid());

revoke all on public.username_changes from anon, authenticated;
grant select on public.username_changes to authenticated;

-- ---------------------------------------------------------------- pode trocar agora?
-- Devolve: can_change, changes_left (na janela de 1 hora), next_change_at (quando libera), reason
create or replace function public.username_status()
returns table (can_change boolean, changes_left int, next_change_at timestamptz, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
    uid      uuid := auth.uid();
    verified boolean;
    first_at timestamptz;  -- primeira troca dos últimos 30 dias
    last_at  timestamptz;  -- última troca
    n        int;          -- trocas desde first_at
begin
    if uid is null then
        return query select false, 0, null::timestamptz, 'not_signed_in'; return;
    end if;

    select p.mc_verified into verified from public.profiles p where p.id = uid;
    if coalesce(verified, false) then
        return query select false, 0, null::timestamptz, 'verified'; return;
    end if;

    select min(c.changed_at), max(c.changed_at), count(*)
      into first_at, last_at, n
      from public.username_changes c
     where c.user_id = uid and c.changed_at > now() - interval '30 days';

    if first_at is null then
        return query select true, 3, null::timestamptz, 'ok'; return;
    end if;

    if now() < first_at + interval '1 hour' and n < 3 then
        return query select true, 3 - n, first_at + interval '1 hour', 'grace'; return;
    end if;

    return query select false, 0, last_at + interval '30 days', 'wait';
end;
$$;
revoke execute on function public.username_status() from public, anon;
grant execute on function public.username_status() to authenticated;

-- ---------------------------------------------------------------- trocar o username
create or replace function public.change_username(new_name text)
returns text
language plpgsql security definer set search_path = '' as $$
declare
    uid  uuid := auth.uid();
    cur  text;
    st   record;
begin
    if uid is null then
        raise exception 'not_signed_in';
    end if;

    new_name := btrim(coalesce(new_name, ''));
    if new_name !~ '^[A-Za-z0-9_]{3,16}$' then
        raise exception 'invalid_username';
    end if;

    select p.username into cur from public.profiles p where p.id = uid for update;
    if cur = new_name then
        raise exception 'same_username';
    end if;

    select * into st from public.username_status();
    if not st.can_change then
        raise exception '%', case st.reason when 'verified' then 'username_verified' else 'username_wait' end;
    end if;

    -- já é de outra pessoa (o próprio dono pode só mudar maiúsculas/minúsculas)
    if exists (select 1 from public.profiles p where lower(p.username) = lower(new_name) and p.id <> uid) then
        raise exception 'username_taken';
    end if;
    -- é o nick verificado de outra pessoa
    if exists (select 1 from public.profiles p where p.mc_verified and lower(p.mc_name) = lower(new_name) and p.id <> uid) then
        raise exception 'username_taken';
    end if;

    update public.profiles set username = new_name, renamed_from = null where id = uid;
    insert into public.username_changes (user_id, old_name, new_name) values (uid, cur, new_name);
    return new_name;
end;
$$;
revoke execute on function public.change_username(text) from public, anon;
grant execute on function public.change_username(text) to authenticated;
