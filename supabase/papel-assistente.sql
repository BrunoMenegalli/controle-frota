-- BM Sistemas — papel "assistente" (já aplicado no bm-sistemas em 01/12/2026, migração papel_assistente)
-- Assistente: lança e corrige tudo, mas não vê custos, não finaliza OS, não altera OS finalizada e não exclui.
alter table public.frota_membros drop constraint if exists frota_membros_role_chk;
alter table public.frota_membros add constraint frota_membros_role_chk check (role = any (array['admin','assistente','membro']));

create or replace function public.is_frota_lancador() returns boolean language sql stable security definer set search_path to 'public' as $f$
  select exists (select 1 from public.frota_membros
    where lower(email) = lower(coalesce(auth.jwt()->>'email','')) and role in ('admin','assistente') and ativo is true);
$f$;
revoke all on function public.is_frota_lancador() from public, anon;
grant execute on function public.is_frota_lancador() to authenticated;

drop policy if exists "maquinas admin insere" on public.frota_maquinas;
drop policy if exists "maquinas admin altera" on public.frota_maquinas;
drop policy if exists "maquinas lancador insere" on public.frota_maquinas;
drop policy if exists "maquinas lancador altera" on public.frota_maquinas;
create policy "maquinas lancador insere" on public.frota_maquinas for insert to authenticated
  with check (public.is_frota_admin() or (public.is_frota_lancador() and deleted_at is null));
create policy "maquinas lancador altera" on public.frota_maquinas for update to authenticated
  using (public.is_frota_lancador())
  with check (public.is_frota_admin() or (public.is_frota_lancador() and deleted_at is null));

drop policy if exists "revisoes criar" on public.frota_revisoes;
drop policy if exists "revisoes admin altera" on public.frota_revisoes;
drop policy if exists "revisoes lancador altera" on public.frota_revisoes;
create policy "revisoes criar" on public.frota_revisoes for insert to authenticated with check (
  public.is_frota_admin()
  or (public.is_frota_membro() and deleted_at is null
      and coalesce(dados->>'aprovadoEm','') = '' and coalesce(dados->>'aprovadoPor','') = '' and coalesce(dados->>'assinaturaAdm','') = ''
      and (public.is_frota_lancador() or dados->>'tipo' = 'os')));
create policy "revisoes lancador altera" on public.frota_revisoes for update to authenticated
  using (public.is_frota_admin() or (public.is_frota_lancador() and coalesce(dados->>'aprovadoEm','') = '' and deleted_at is null))
  with check (public.is_frota_admin() or (public.is_frota_lancador() and deleted_at is null
      and coalesce(dados->>'aprovadoEm','') = '' and coalesce(dados->>'aprovadoPor','') = '' and coalesce(dados->>'assinaturaAdm','') = ''));
