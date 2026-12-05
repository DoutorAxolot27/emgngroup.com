-- =====================================================================================
-- ADMIN: ver e mudar nome, sobrenome e telefone de uma Conta EMGN (pelo SQL Editor do Supabase)
-- Não precisa rodar este arquivo inteiro: copie só o bloco que quer usar, troque o e-mail e clique em Run.
-- Nome, sobrenome e telefone ficam nos dados do login (auth.users → raw_user_meta_data).
-- =====================================================================================

-- 1) VER uma conta (troque o e-mail)
select
  u.email,
  u.raw_user_meta_data ->> 'first_name' as nome,
  u.raw_user_meta_data ->> 'last_name'  as sobrenome,
  u.raw_user_meta_data ->> 'phone'      as telefone,
  p.username                            as "@"
from auth.users u
left join public.profiles p on p.id = u.id
where u.email = 'email@da.pessoa';


-- 2) MUDAR nome, sobrenome e telefone (troque os valores e o e-mail).
--    Para apagar um campo, use '' (vazio).
update auth.users
set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object(
  'first_name', 'Nome',
  'last_name',  'Sobrenome',
  'phone',      '+55 11 91234-5678'
)
where email = 'email@da.pessoa';
-- A pessoa vê a mudança na próxima vez que entrar (ou quando o login renovar, em até 1 hora).


-- 3) MUDAR só o nome (exemplo de um campo só)
update auth.users
set raw_user_meta_data = coalesce(raw_user_meta_data, '{}'::jsonb) || jsonb_build_object('first_name', 'Nome')
where email = 'email@da.pessoa';
