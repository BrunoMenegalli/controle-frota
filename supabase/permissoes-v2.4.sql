-- BM Sistemas — Controle de Frota v2.4 — Permissões
-- Rodar UMA vez no Supabase: painel → SQL Editor → colar tudo → Run.
-- Pode rodar de novo sem problema (recria as políticas).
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

-- Fotos e assinaturas: membro envia, só o admin apaga
drop policy if exists "frota media delete" on storage.objects;
create policy "frota media delete" on storage.objects
  for delete to authenticated using (bucket_id = 'frota-media' and public.is_frota_admin());
