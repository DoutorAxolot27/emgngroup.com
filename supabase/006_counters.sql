-- =====================================================================================
-- 006 · Contadores públicos do Dotohoz: downloads feitos pelo site e o botão "Curti".
-- Rodar uma vez no SQL Editor do Supabase (pode rodar de novo sem problema).
--
-- O que guarda: só números (nome do mod -> quantidade). Nenhum dado de quem clicou.
-- Quem pode: qualquer visitante lê os números e soma +1 pela função; ninguém edita a tabela direto.
-- Limite: só aceita os nomes da lista abaixo (não dá para criar contadores novos de fora).
-- Observação: é um contador simples. Alguém insistente pode inflar o número clicando muito;
-- o site evita contar o mesmo navegador duas vezes no mesmo dia, mas isso não é uma trava de segurança.
-- =====================================================================================

create table if not exists public.site_counters (
  key        text primary key,
  count      bigint not null default 0,
  updated_at timestamptz not null default now()
);

alter table public.site_counters enable row level security;

-- leitura pública dos números
drop policy if exists "contadores: todo mundo le" on public.site_counters;
create policy "contadores: todo mundo le" on public.site_counters
  for select to anon, authenticated using (true);

-- ninguém grava direto na tabela: só pela função abaixo
revoke insert, update, delete on public.site_counters from anon, authenticated;
grant select on public.site_counters to anon, authenticated;

-- +1 num contador da lista
create or replace function public.bump_counter(p_key text)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count bigint;
begin
  if p_key is null or p_key not in (
    'dl:core', 'dl:tumcase', 'dl:aicarino', 'dl:customskins',
    'dl:simplemachines', 'dl:zoom', 'dl:eleti', 'dl:shaders',
    'like:dotohoz'
  ) then
    raise exception 'contador desconhecido';
  end if;

  insert into public.site_counters as c (key, count, updated_at)
  values (p_key, 1, now())
  on conflict (key) do update set count = c.count + 1, updated_at = now()
  returning c.count into v_count;

  return v_count;
end;
$$;

revoke all on function public.bump_counter(text) from public;
grant execute on function public.bump_counter(text) to anon, authenticated;
