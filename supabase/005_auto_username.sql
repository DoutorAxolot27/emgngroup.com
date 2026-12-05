-- =====================================================================================
-- Conta EMGN: criar conta só com nome, sobrenome, e-mail e senha (sem @)
-- Rode DEPOIS do 004_names.sql. Cole no SQL Editor do Supabase e clique em Run. Pode rodar de novo.
--
-- Como funciona:
--  - Quem cria a conta pelo site não escolhe o @. O banco cria um @ provisório (ex.: user482193)
--    e marca username_auto = true.
--  - Na primeira vez que a pessoa escolher o @ dela no Perfil APSO, essa troca NÃO conta no limite
--    (1 hora / 3 trocas / 30 dias). Depois disso vale a regra normal.
--  - Quem cria a conta pelo Peppa Client continua mandando o @ e nada muda para ele.
--  - Nome e sobrenome ficam nos dados do login (Supabase Auth), não na tabela de perfis:
--    só a própria pessoa vê.
--
-- ATENÇÃO: se um dia rodar de novo o schema.sql do Peppa Client, rode este arquivo depois dele,
-- porque o schema.sql volta a função handle_new_user para a versão antiga.
-- =====================================================================================

alter table public.profiles add column if not exists username_auto boolean not null default false;

-- ---------------------------------------------------------------- perfil novo
create or replace function public.handle_new_user() returns trigger
    language plpgsql security definer set search_path = '' as $$
declare
    wanted text := btrim(coalesce(new.raw_user_meta_data ->> 'username', ''));
    pick   text;
    auto   boolean := false;
    tries  int := 0;
begin
    if wanted ~ '^[A-Za-z0-9_]{3,16}$'
       and not exists (select 1 from public.profiles p where lower(p.username) = lower(wanted)) then
        pick := wanted;
    else
        -- @ provisório: user + 6 números, até achar um livre
        auto := true;
        loop
            pick := 'user' || lpad((floor(random() * 1000000))::int::text, 6, '0');
            exit when not exists (select 1 from public.profiles p where lower(p.username) = lower(pick));
            tries := tries + 1;
            if tries > 20 then
                pick := 'user' || substr(replace(new.id::text, '-', ''), 1, 12);
                exit;
            end if;
        end loop;
    end if;

    insert into public.profiles (id, username, username_auto) values (new.id, pick, auto);
    return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------------------------------------------------------------- pode trocar agora?
-- Igual ao 004, mas o @ provisório sempre pode trocar (reason = 'auto').
create or replace function public.username_status()
returns table (can_change boolean, changes_left int, next_change_at timestamptz, reason text)
language plpgsql stable security definer set search_path = '' as $$
declare
    uid      uuid := auth.uid();
    verified boolean;
    is_auto  boolean;
    first_at timestamptz;
    last_at  timestamptz;
    n        int;
begin
    if uid is null then
        return query select false, 0, null::timestamptz, 'not_signed_in'; return;
    end if;

    select p.mc_verified, p.username_auto into verified, is_auto from public.profiles p where p.id = uid;
    if coalesce(verified, false) then
        return query select false, 0, null::timestamptz, 'verified'; return;
    end if;
    if coalesce(is_auto, false) then
        return query select true, 3, null::timestamptz, 'auto'; return;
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
    uid     uuid := auth.uid();
    cur     text;
    is_auto boolean;
    st      record;
begin
    if uid is null then
        raise exception 'not_signed_in';
    end if;

    new_name := btrim(coalesce(new_name, ''));
    if new_name !~ '^[A-Za-z0-9_]{3,16}$' then
        raise exception 'invalid_username';
    end if;

    select p.username, p.username_auto into cur, is_auto from public.profiles p where p.id = uid for update;
    if cur = new_name then
        raise exception 'same_username';
    end if;

    select * into st from public.username_status();
    if not st.can_change then
        raise exception '%', case st.reason when 'verified' then 'username_verified' else 'username_wait' end;
    end if;

    if exists (select 1 from public.profiles p where lower(p.username) = lower(new_name) and p.id <> uid) then
        raise exception 'username_taken';
    end if;
    if exists (select 1 from public.profiles p where p.mc_verified and lower(p.mc_name) = lower(new_name) and p.id <> uid) then
        raise exception 'username_taken';
    end if;

    update public.profiles set username = new_name, renamed_from = null, username_auto = false where id = uid;
    -- a troca do @ provisório é de graça: não entra no histórico (não gasta o limite)
    if not coalesce(is_auto, false) then
        insert into public.username_changes (user_id, old_name, new_name) values (uid, cur, new_name);
    end if;
    return new_name;
end;
$$;
revoke execute on function public.change_username(text) from public, anon;
grant execute on function public.change_username(text) to authenticated;
