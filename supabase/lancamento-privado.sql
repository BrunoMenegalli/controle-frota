-- BM Sistemas — v3.16.0: lançamento privado
--
-- Um lançamento marcado como privado (dados.privado = true) só é entregue ao administrador:
-- o registro, os valores e os arquivos ligados a ele. Para os outros logins o banco responde
-- como se o lançamento não existisse.
-- As vendas (tipo = 'venda'), que o app já mostrava só ao administrador, passam a ter a mesma
-- proteção no banco.
--
-- Rodar uma vez no SQL Editor do Supabase (já aplicado no projeto em 06/12/2026).

-- 1. O que é "só do administrador"
create or replace function public.frota_so_admin(dados jsonb)
returns boolean
language sql
immutable
set search_path to 'public'
as $fn$
  select coalesce(dados->>'privado', '') = 'true' or coalesce(dados->>'tipo', '') = 'venda';
$fn$;

revoke all on function public.frota_so_admin(jsonb) from public, anon;
grant execute on function public.frota_so_admin(jsonb) to authenticated, service_role;

-- 2. Leitura, criação e alteração dos lançamentos
alter policy "revisoes ler" on public.frota_revisoes
  using (public.is_frota_membro() and (public.is_frota_admin() or not public.frota_so_admin(dados)));

alter policy "revisoes criar" on public.frota_revisoes
  with check (
    public.is_frota_admin()
    or (
      public.is_frota_membro()
      and deleted_at is null
      and coalesce(dados->>'aprovadoEm', '') = ''
      and coalesce(dados->>'aprovadoPor', '') = ''
      and coalesce(dados->>'assinaturaAdm', '') = ''
      and (public.is_frota_lancador() or (dados->>'tipo') = 'os')
      and not public.frota_so_admin(dados)
    )
  );

alter policy "revisoes lancador altera" on public.frota_revisoes
  using (
    public.is_frota_admin()
    or (
      public.is_frota_lancador()
      and coalesce(dados->>'aprovadoEm', '') = ''
      and deleted_at is null
      and not public.frota_so_admin(dados)
    )
  )
  with check (
    public.is_frota_admin()
    or (
      public.is_frota_lancador()
      and deleted_at is null
      and coalesce(dados->>'aprovadoEm', '') = ''
      and coalesce(dados->>'aprovadoPor', '') = ''
      and coalesce(dados->>'assinaturaAdm', '') = ''
      and not public.frota_so_admin(dados)
    )
  );

-- 3. Valores: o assistente não recebe o custo nem o total de lançamento privado
create or replace function public.frota_financeiro_equipe()
returns table(revisao_id text, custo numeric, mao_obra numeric, total_pecas numeric, pecas jsonb)
language sql
stable security definer
set search_path to 'public'
as $fn$
  select f.revisao_id, f.custo, f.mao_obra, f.total_pecas, f.pecas
  from public.frota_financeiro f
  join public.frota_revisoes r on r.id = f.revisao_id and r.deleted_at is null
  where public.is_frota_lancador()
    and (public.is_frota_admin() or not public.frota_so_admin(r.dados))
$fn$;

create or replace function public.frota_totais_por_maquina()
returns table(maquina_id text, total numeric, registros integer)
language sql
stable security definer
set search_path to 'public'
as $fn$
  select r.maquina_id, coalesce(sum(f.custo),0), count(*)::int
  from public.frota_revisoes r
  join public.frota_financeiro f on f.revisao_id = r.id
  where r.deleted_at is null and (public.is_frota_admin() or public.is_frota_lancador())
    and (public.is_frota_admin() or not public.frota_so_admin(r.dados))
  group by r.maquina_id
$fn$;

-- 4. Aparelho de quem não é administrador: descobre quais dos lançamentos que ele JÁ tem guardados
--    passaram a ser só do administrador, para apagar a cópia local. Só responde sobre os ids que o
--    próprio aparelho envia; não lista nada além disso.
create or replace function public.frota_revisoes_ocultas(p_ids text[])
returns setof text
language sql
stable security definer
set search_path to 'public'
as $fn$
  select r.id
  from public.frota_revisoes r
  where coalesce(array_length(p_ids, 1), 0) between 1 and 5000
    and r.id = any(p_ids)
    and public.is_frota_membro()
    and not public.is_frota_admin()
    and public.frota_so_admin(r.dados)
$fn$;

revoke all on function public.frota_revisoes_ocultas(text[]) from public, anon;
grant execute on function public.frota_revisoes_ocultas(text[]) to authenticated, service_role;

-- 5. Arquivos: foto ou documento de um lançamento só do administrador não é entregue aos outros,
--    em qualquer pasta (fotos em rev/<id>/ e arquivos listados em dados.arquivos do lançamento).
create or replace function public.frota_arquivo_privado(p_name text)
returns boolean
language sql
stable security definer
set search_path to 'public'
as $fn$
  select exists (
    select 1
    from public.frota_revisoes r
    where public.frota_so_admin(r.dados)
      and (
        starts_with(p_name, 'rev/' || r.id || '/')
        or exists (
          select 1
          from jsonb_array_elements(
                 case when jsonb_typeof(r.dados->'arquivos') = 'array' then r.dados->'arquivos' else '[]'::jsonb end
               ) a
          where a->>'ref' = 'storage:' || p_name
        )
      )
  );
$fn$;

revoke all on function public.frota_arquivo_privado(text) from public, anon;
grant execute on function public.frota_arquivo_privado(text) to authenticated, service_role;

alter policy "frota media select" on storage.objects
  using (
    bucket_id = 'frota-media'
    and public.is_frota_membro()
    and (
      public.is_frota_admin()
      or (
        (storage.foldername(name))[1] is distinct from 'financeiro'
        and (storage.foldername(name))[1] is distinct from 'nf'
        and not public.frota_arquivo_privado(name)
      )
    )
  );
