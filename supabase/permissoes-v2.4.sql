-- BM Sistemas — Controle de Frota v2.4 — Permissões
-- Já aplicado no projeto bm-sistemas em 01/12/2026 (migração permissoes_v2_4_somente_admin_altera).
-- Só é preciso rodar de novo num projeto novo: painel → SQL Editor → colar tudo → Run.
--
-- Regra:
--   • Administrador: cria, altera, exclui e aprova tudo.
--   • Membro: só VÊ tudo e CRIA Ordem de Serviço nova (sem aprovação).
--     Depois de lançada, a OS só pode ser alterada pelo administrador.
--     A OS só fica finalizada quando o administrador assina.

-- Equipamentos: membros só leem; só o admin grava
drop policy if exists "auth all maquinas" on public.frota_maquinas;
drop policy if exists "maquinas ler" on public.frota_maquinas;
drop policy if exists "maquinas admin insere" on public.frota_maquinas;
drop policy if exists "maquinas admin altera" on public.frota_maquinas;
drop policy if exists "maquinas admin exclui" on public.frota_maquinas;
create policy "maquinas ler" on public.frota_maquinas
  for select to authenticated using (public.is_frota_membro());
create policy "maquinas admin insere" on public.frota_maquinas
  for insert to authenticated with check (public.is_frota_admin());
create policy "maquinas admin altera" on public.frota_maquinas
  for update to authenticated using (public.is_frota_admin()) with check (public.is_frota_admin());
create policy "maquinas admin exclui" on public.frota_maquinas
  for delete to authenticated using (public.is_frota_admin());

-- OS / revisões / recibos: membro só cria OS nova, sem aprovação
drop policy if exists "auth all revisoes" on public.frota_revisoes;
drop policy if exists "revisoes ler" on public.frota_revisoes;
drop policy if exists "revisoes criar" on public.frota_revisoes;
drop policy if exists "revisoes admin altera" on public.frota_revisoes;
drop policy if exists "revisoes admin exclui" on public.frota_revisoes;
create policy "revisoes ler" on public.frota_revisoes
  for select to authenticated using (public.is_frota_membro());
create policy "revisoes criar" on public.frota_revisoes
  for insert to authenticated with check (
    public.is_frota_admin()
    or (
      public.is_frota_membro()
      and deleted_at is null
      and dados->>'tipo' = 'os'
      and coalesce(dados->>'aprovadoEm', '') = ''
      and coalesce(dados->>'aprovadoPor', '') = ''
      and coalesce(dados->>'assinaturaAdm', '') = ''
    )
  );
create policy "revisoes admin altera" on public.frota_revisoes
  for update to authenticated using (public.is_frota_admin()) with check (public.is_frota_admin());
create policy "revisoes admin exclui" on public.frota_revisoes
  for delete to authenticated using (public.is_frota_admin());

-- Fotos e assinaturas: membro envia arquivo novo; só o administrador sobrescreve ou apaga
drop policy if exists "frota media delete" on storage.objects;
create policy "frota media delete" on storage.objects
  for delete to authenticated using (bucket_id = 'frota-media' and public.is_frota_admin());
drop policy if exists "frota media update" on storage.objects;
create policy "frota media update" on storage.objects
  for update to authenticated
  using (bucket_id = 'frota-media' and public.is_frota_admin())
  with check (bucket_id = 'frota-media' and public.is_frota_admin());
